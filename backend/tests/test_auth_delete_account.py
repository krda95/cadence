import uuid

import pytest
from fastapi import HTTPException, status

from app.api.v1 import auth
from app.dependencies.auth import CurrentUser
from app.schemas.auth import DeleteAccountRequest

EMAIL_USER = CurrentUser(
    id=uuid.uuid4(), email="ada@example.com", username="ada", providers=("email",)
)
GOOGLE_USER = CurrentUser(
    id=uuid.uuid4(), email="ada@gmail.com", username="Ada", providers=("google",)
)


class FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None) -> None:
        self.status_code = status_code
        self._payload = payload or {}

    def json(self) -> dict:
        return self._payload


class FakeAsyncClient:
    post_response = FakeResponse(status.HTTP_200_OK, {"access_token": "t"})
    delete_response = FakeResponse(status.HTTP_200_OK)
    posts: list[dict] = []
    deletes: list[str] = []

    def __init__(self, *args, **kwargs) -> None:
        pass

    async def __aenter__(self) -> "FakeAsyncClient":
        return self

    async def __aexit__(self, *args) -> None:
        return None

    async def post(self, *args, **kwargs) -> FakeResponse:
        self.__class__.posts.append(kwargs)
        return self.__class__.post_response

    async def delete(self, url: str, **kwargs) -> FakeResponse:
        self.__class__.deletes.append(url)
        return self.__class__.delete_response


class FakeProfile:
    avatar_url = "user/avatar.webp"


class FakeSession:
    def __init__(self, profile: FakeProfile | None = FakeProfile()) -> None:
        self.profile = profile
        self.calls: list[str] = []

    async def get(self, model, key):
        return self.profile

    async def delete(self, obj) -> None:
        self.calls.append("delete")

    async def flush(self) -> None:
        self.calls.append("flush")

    async def commit(self) -> None:
        self.calls.append("commit")


class FakeAvatarService:
    removed: list[str] = []
    fail = False

    def delete_avatar(self, path: str) -> None:
        if self.__class__.fail:
            raise RuntimeError("storage down")
        self.__class__.removed.append(path)


@pytest.fixture(autouse=True)
def patch_dependencies(monkeypatch: pytest.MonkeyPatch) -> None:
    FakeAsyncClient.post_response = FakeResponse(
        status.HTTP_200_OK, {"access_token": "t"}
    )
    FakeAsyncClient.delete_response = FakeResponse(status.HTTP_200_OK)
    FakeAsyncClient.posts = []
    FakeAsyncClient.deletes = []
    FakeAvatarService.removed = []
    FakeAvatarService.fail = False

    monkeypatch.setattr(auth.httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(auth, "AvatarService", FakeAvatarService)
    monkeypatch.setattr(
        auth,
        "get_settings",
        lambda: type(
            "Settings",
            (),
            {
                "supabase_url": "https://example.supabase.co",
                "supabase_api_key": "anon",
                "supabase_service_role_key": "service-role",
            },
        )(),
    )


async def test_email_user_with_correct_password_loses_data_auth_and_avatar() -> None:
    session = FakeSession()

    await auth.delete_account(
        DeleteAccountRequest(password="secret"), EMAIL_USER, session
    )

    assert session.calls == ["delete", "flush", "commit"]
    assert FakeAsyncClient.deletes == [
        f"https://example.supabase.co/auth/v1/admin/users/{EMAIL_USER.id}"
    ]
    assert FakeAvatarService.removed == ["user/avatar.webp"]


async def test_wrong_password_changes_nothing() -> None:
    FakeAsyncClient.post_response = FakeResponse(status.HTTP_400_BAD_REQUEST)
    session = FakeSession()

    with pytest.raises(HTTPException) as exc:
        await auth.delete_account(
            DeleteAccountRequest(password="nope"), EMAIL_USER, session
        )

    assert exc.value.status_code == status.HTTP_400_BAD_REQUEST
    assert session.calls == []
    assert FakeAsyncClient.deletes == []


async def test_email_user_must_give_a_password() -> None:
    with pytest.raises(HTTPException) as exc:
        await auth.delete_account(
            DeleteAccountRequest(confirmation="DELETE"), EMAIL_USER, FakeSession()
        )

    assert exc.value.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.parametrize("confirmation", [None, "", "delete", "yes"])
async def test_google_user_must_type_delete(confirmation: str | None) -> None:
    session = FakeSession()

    with pytest.raises(HTTPException) as exc:
        await auth.delete_account(
            DeleteAccountRequest(confirmation=confirmation), GOOGLE_USER, session
        )

    assert exc.value.status_code == status.HTTP_400_BAD_REQUEST
    assert session.calls == []


async def test_google_user_typing_delete_needs_no_password() -> None:
    session = FakeSession()

    await auth.delete_account(
        DeleteAccountRequest(confirmation="DELETE"), GOOGLE_USER, session
    )

    assert FakeAsyncClient.posts == []
    assert session.calls == ["delete", "flush", "commit"]


async def test_supabase_failure_keeps_the_data_so_the_user_can_retry() -> None:
    FakeAsyncClient.delete_response = FakeResponse(
        status.HTTP_500_INTERNAL_SERVER_ERROR
    )
    session = FakeSession()

    with pytest.raises(HTTPException) as exc:
        await auth.delete_account(
            DeleteAccountRequest(password="secret"), EMAIL_USER, session
        )

    assert exc.value.status_code == status.HTTP_502_BAD_GATEWAY
    assert "commit" not in session.calls
    assert FakeAvatarService.removed == []


async def test_retry_after_auth_user_is_already_gone_still_succeeds() -> None:
    FakeAsyncClient.delete_response = FakeResponse(status.HTTP_404_NOT_FOUND)
    session = FakeSession(profile=None)

    await auth.delete_account(
        DeleteAccountRequest(password="secret"), EMAIL_USER, session
    )

    assert session.calls == ["commit"]


async def test_avatar_cleanup_failure_does_not_fail_the_deletion() -> None:
    FakeAvatarService.fail = True
    session = FakeSession()

    await auth.delete_account(
        DeleteAccountRequest(password="secret"), EMAIL_USER, session
    )

    assert session.calls == ["delete", "flush", "commit"]
