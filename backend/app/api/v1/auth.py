import logging
import uuid
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import RedirectResponse
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db_session
from app.dependencies.auth import CurrentUser, get_current_user
from app.models.profile import Profile
from app.schemas.auth import (
    ChangePasswordRequest,
    DeleteAccountRequest,
    ForgotPasswordRequest,
    LoginRequest,
    LoginResponse,
    MessageResponse,
    RefreshTokenRequest,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
)
from app.services.avatar_service import AvatarService

router = APIRouter(
    prefix="/auth",
    tags=["Auth"],
)

logger = logging.getLogger(__name__)

DELETE_CONFIRMATION = "DELETE"


async def _password_grant(email: str, password: str) -> httpx.Response:
    settings = get_settings()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            return await client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/token",
                params={
                    "grant_type": "password",
                },
                headers={
                    "apikey": settings.supabase_api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "email": email,
                    "password": password,
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from error


async def _update_password(access_token: str, password: str) -> httpx.Response:
    settings = get_settings()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            return await client.put(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
                headers={
                    "apikey": settings.supabase_api_key,
                    "Authorization": f"Bearer {access_token}",
                    "Content-Type": "application/json",
                },
                json={
                    "password": password,
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from error


async def _confirm_account_deletion(
    payload: DeleteAccountRequest, user: CurrentUser
) -> None:
    if "email" not in user.providers:
        if payload.confirmation != DELETE_CONFIRMATION:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Type {DELETE_CONFIRMATION} to confirm",
            )
        return

    if not payload.password or not user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Enter your password to delete your account",
        )

    grant = await _password_grant(user.email, payload.password)

    # 400, not 401: the frontend interceptor treats 401 as an expired session.
    if grant.status_code in {
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password is incorrect",
        )

    if grant.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to verify password",
        )


async def _delete_auth_user(user_id: uuid.UUID) -> None:
    settings = get_settings()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.delete(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}",
                headers={
                    "apikey": settings.supabase_service_role_key,
                    "Authorization": f"Bearer {settings.supabase_service_role_key}",
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from error

    if response.status_code not in {
        status.HTTP_200_OK,
        status.HTTP_204_NO_CONTENT,
        status.HTTP_404_NOT_FOUND,
    }:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to delete account",
        )


@router.get("/oauth/google", status_code=status.HTTP_307_TEMPORARY_REDIRECT)
async def start_google_oauth() -> RedirectResponse:
    settings = get_settings()

    query = urlencode(
        {
            "provider": "google",
            "redirect_to": f"{settings.frontend_url.rstrip('/')}/auth/callback",
        }
    )

    return RedirectResponse(
        f"{settings.supabase_url.rstrip('/')}/auth/v1/authorize?{query}"
    )


@router.post("/login", response_model=LoginResponse)
async def login(payload: LoginRequest) -> LoginResponse:
    response = await _password_grant(str(payload.email), payload.password)

    if response.status_code in {
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
    }:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Authentication service returned an unexpected response",
        )

    try:
        return LoginResponse.model_validate(response.json())
    except (ValueError, ValidationError) as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Authentication service returned an invalid response",
        ) from error


@router.post(
    "/refresh",
    response_model=LoginResponse,
)
async def refresh_session(
    payload: RefreshTokenRequest,
) -> LoginResponse:
    settings = get_settings()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                f"{str(settings.supabase_url).rstrip('/')}/auth/v1/token",
                params={
                    "grant_type": "refresh_token",
                },
                headers={
                    "apikey": settings.supabase_api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "refresh_token": payload.refresh_token,
                },
            )

    except httpx.RequestError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from error

    if response.status_code in {
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
    }:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid or expired",
        )

    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to refresh session",
        )

    try:
        return LoginResponse.model_validate(response.json())

    except (ValueError, ValidationError) as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Authentication service returned an invalid response",
        ) from error


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(payload: RegisterRequest) -> RegisterResponse:
    settings = get_settings()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/signup",
                headers={
                    "apikey": settings.supabase_api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "email": str(payload.email),
                    "password": payload.password,
                    "data": {
                        "display_name": payload.username,
                    },
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from error

    if response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid registration data",
        )

    if response.status_code not in {
        status.HTTP_200_OK,
        status.HTTP_201_CREATED,
    }:
        error_data = response.json()

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=error_data.get(
                "msg",
                "Unable to create account",
            ),
        )

    auth_data = response.json()
    user = auth_data["user"]

    return RegisterResponse(
        user_id=user["id"],
        email=user["email"],
        email_confirmation_required=auth_data.get("session") is None,
    )


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
)
async def forgot_password(
    payload: ForgotPasswordRequest,
) -> MessageResponse:
    settings = get_settings()

    redirect_url = f"{settings.frontend_url.rstrip('/')}/reset-password"

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/recover",
                params={
                    "redirect_to": redirect_url,
                },
                headers={
                    "apikey": settings.supabase_api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "email": str(payload.email),
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from error

    if response.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Please wait before requesting another reset email",
        )

    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to send password reset email",
        )

    return MessageResponse(
        message=(
            "If an account exists for this email, a password reset link has been sent."
        ),
    )


@router.post(
    "/reset-password",
    response_model=MessageResponse,
)
async def reset_password(
    payload: ResetPasswordRequest,
) -> MessageResponse:
    response = await _update_password(payload.access_token, payload.password)

    if response.status_code in {
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
    }:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Password reset link is invalid or expired",
        )

    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to update password",
        )

    return MessageResponse(
        message="Password has been updated successfully",
    )


@router.post(
    "/change-password",
    response_model=MessageResponse,
)
async def change_password(
    payload: ChangePasswordRequest,
    current_user: CurrentUser = Depends(get_current_user),
) -> MessageResponse:
    if not current_user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account has no email address",
        )

    grant = await _password_grant(current_user.email, payload.current_password)

    if grant.status_code in {
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    if grant.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to verify current password",
        )

    try:
        fresh_access_token = grant.json()["access_token"]
    except (ValueError, KeyError) as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Authentication service returned an invalid response",
        ) from error

    response = await _update_password(fresh_access_token, payload.new_password)

    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to update password",
        )

    return MessageResponse(
        message="Password has been changed successfully",
    )


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    payload: DeleteAccountRequest,
    current_user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await _confirm_account_deletion(payload, current_user)

    profile = await session.get(Profile, current_user.id)
    avatar_path = profile.avatar_url if profile else None

    if profile is not None:
        # Goals and their entries go with it (ON DELETE CASCADE).
        await session.delete(profile)
        await session.flush()

    await _delete_auth_user(current_user.id)

    try:
        await session.commit()
    except Exception:
        logger.exception(
            "Auth user %s deleted but profile commit failed", current_user.id
        )
        raise

    if avatar_path:
        try:
            AvatarService().delete_avatar(avatar_path)
        except Exception:
            logger.warning("Could not remove avatar %s of deleted user", avatar_path)
