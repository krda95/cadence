# Cadence – Product Roadmap

## 1. Product Vision

AI-powered Habit Tracker & Personal Coach.

### Goals

- Build a strong developer portfolio.
- Create a useful product for real users.
- Explore future SaaS monetization.

## 2. Product Strategy

### Core Pillars

- Track – Track daily habits and goals.
- Understand – Analyze progress and patterns.
- Improve – AI coaching and recommendations.

### Monetization

Freemium model (future consideration).

## 3. Roadmap

### Backlog

- [x] Different progress treatment of lack of entries input
- [ ] Edit username
- [ ] Merge goals (sum, diff)

### Phase 1 – Product Experience

- [x] Activity Chart
- [x] Historical Entries Editing
- [x] Change of weekly algorithm
- [x] Quick Increment
- [x] Google OAuth, Change Password, Close Account
- [x] Change weekly entry status
- [ ] Privacy Policy & Terms of Service pages
- [ ] Onboarding Wizard
- [ ] Goal Templates

### Phase 2 – AI Coach 2.0

- [ ] AI Goal Creation
- [ ] AI Goal Editing
- [ ] AI Entry Editing
- [ ] AI Progress Analysis
- [ ] Personalized Recommendations

### Phase 3 – Automation

- [ ] Notification Preferences
- [ ] Scheduler
- [ ] RabbitMQ + Celery
- [ ] Web Push Notifications
- [ ] Weekly AI Reports

### Phase 4 – Product Maturity

- [ ] Public landing page (app homepage instead of /login)
- [ ] Own domain + Supabase Custom Domain
- [ ] Google OAuth branding verification
- [ ] What's New
- [ ] Passkeys
- [ ] Advanced Analytics
- [ ] Subscriptions & Payments

## 4. Technical Decisions

### Frontend

- Angular 22

### Backend

- FastAPI
- PostgreSQL
- Supabase

### Planned Technologies

- RabbitMQ
- Celery
- Web Push API
- AI Tool Calling

## 5. Ideas & Backlog

- Calendar Heatmap
- PWA
- AI-generated weekly insights
- Product Analytics

## 6. Decision Log

### 2026-10-28

- Cadence will evolve into an AI Habit Coach.
- The project serves both portfolio and SaaS goals.
- Freemium is the preferred future monetization model.
- Activity Chart is the next planned feature.

### 2026-12-04

- Google OAuth branding verification is deferred until Cadence has its own domain.
- The unverifiable `*.supabase.co` authorized domain will be solved with Supabase Custom Domain, not by moving to Google Identity Services.
- Privacy Policy and Terms pages are built now, because they don't depend on the domain.
