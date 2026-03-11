# Dementia App API Contract (v1)

Base URL: `http://localhost:4000/api`

## Auth
- `POST /auth/register`
- `POST /auth/login`

## Pairing
- `POST /pairing/create-key`
- `POST /pairing/join`
- `GET /pairing/status`

## Tracking
- `POST /heartbeats`
- `GET /heartbeats/latest/:patientId`
- `POST /geofence`
- `GET /geofence/:patientId`

## AI Inputs
- `POST /clinical-form`
- `GET /clinical-form/trends/:patientId`
- `POST /mri/upload` (multipart: field `mri`)
- `GET /mri/latest/:patientId`

## Risk
- `GET /risk/current/:patientId`
- `GET /risk/history/:patientId`

## Alerts
- `GET /alerts`
- `POST /alerts/:id/ack`

## LLM
- `POST /llm/trend-analysis`
- `POST /llm/query-records`

## Reports
- `POST /reports/generate`
- `GET /reports/:id/download`

## Realtime Socket
Socket.IO connection query:
- `userId`
- `role` (`patient` or `guardian`)

Events:
- server -> client: `alert:new`
- client -> server: `join-patient-room`
