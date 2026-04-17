# HNG Stage 1 - Profile Classification API

A REST API that classifies names using Genderize, Agify, and Nationalize APIs and stores results in PostgreSQL.

## Endpoints

- POST /api/profiles — Create a profile
- GET /api/profiles — Get all profiles (filter by gender, country_id, age_group)
- GET /api/profiles/:id — Get single profile
- DELETE /api/profiles/:id — Delete profile

