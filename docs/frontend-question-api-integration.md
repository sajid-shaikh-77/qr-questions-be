# Frontend integration: questions API

This guide covers the question queue endpoints in the QR Questions backend.

## Base URL and authentication

Use the deployed backend origin as `API_BASE_URL`, for example:

```text
https://your-backend.example.com
```

Question submission is public. Admin question-list, selection, detail, and delete endpoints require an admin access token. Send the token returned by admin login as a bearer token:

```http
Authorization: Bearer <accessToken>
```

The backend also accepts its `accessToken` cookie. When using cookies from a separate frontend origin, send requests with `credentials: "include"` and configure the backend CORS origin to the exact frontend origin. Production frontend and backend must use HTTPS.

Question IDs are MongoDB IDs returned as strings. Use the `id` from an API response; do not use IDs from frontend mock data.

## Question response shape

List items, selected items, detail responses, and successful submission responses use this object:

```json
{
  "id": "507f1f77bcf86cd799439011",
  "room": "room:main",
  "text": null,
  "audio": "data:audio/webm;base64,...",
  "createdAt": "2026-01-18T13:32:54.017Z",
  "status": "pending"
}
```

`text` and `audio` can each be `null`. `audio` is the stored audio data URL. The server owns `id`, `createdAt`, and `status`.

## Public submission

### `POST /api/v1/questions`

Submit a text question, audio question, or both. The room must already exist and be active.

```json
{
  "room": "room:main",
  "text": "What is your name?",
  "audio": null
}
```

For audio, send a base64 audio data URL, such as `data:audio/webm;base64,...`; for audio-only questions set `text` to `null`. The maximum text length is 5,000 characters, audio data URL length is 900,000 characters, and the request body limit is 1 MB. This endpoint permits 10 submissions per IP per 15 minutes.

Success is HTTP `201`:

```json
{
  "success": true,
  "data": {
    "id": "507f1f77bcf86cd799439011",
    "room": "room:main",
    "text": "What is your name?",
    "audio": null,
    "createdAt": "2026-01-18T13:32:54.017Z",
    "status": "pending"
  },
  "message": "Question submitted successfully"
}
```

## Admin queue

All endpoints below require the admin access token.

### `POST /api/v1/admin/change-password`

Change the authenticated admin's password. Send the current password as `oldPassword` and the new password as `newPassword`; password confirmation is validated by the frontend and is not sent to this endpoint.

```http
POST /api/v1/admin/change-password
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "oldPassword": "current-password",
  "newPassword": "new-unique-password"
}
```

An incorrect current password returns HTTP `400`. A successful request returns HTTP `200`.

### `GET /api/v1/admin/questions`

Returns non-deleted questions with status `pending`, newest first:

```json
{
  "success": true,
  "data": [
    {
      "id": "507f1f77bcf86cd799439011",
      "room": "room:main",
      "text": "What is your name?",
      "audio": null,
      "createdAt": "2026-01-18T13:32:54.017Z",
      "status": "pending"
    }
  ],
  "message": "Questions fetched successfully"
}
```

### `GET /api/v1/admin/questions/selected`

Returns non-deleted questions with status `reviewing`. Each item has the same question response shape.

### `GET /api/v1/admin/questions/:questionId`

Returns one non-deleted question in `data`, with the same question response shape.

### `PATCH /api/v1/admin/questions/:questionId/select`

Call this when an admin double-clicks a pending question (or activates the selection action). It atomically changes the status from `pending` to `reviewing`.

```http
PATCH /api/v1/admin/questions/507f1f77bcf86cd799439011/select
Authorization: Bearer <accessToken>
```

The response is HTTP `200`; `data` is the updated question, now with `"status": "reviewing"`. Repeating the request for an already-selected question succeeds without moving it again.

**Frontend flow:** while the request is pending, disable selection for that card to avoid duplicate calls. On success, remove the returned question from the pending list and add it to the selected list, or refetch both GET endpoints. On failure, leave the question in its current list and show the API error.

### `DELETE /api/v1/admin/questions/:questionId`

Soft-deletes a question by setting `deletedAt`; it disappears from both queue GET endpoints. It is not physically removed from MongoDB.

```http
DELETE /api/v1/admin/questions/507f1f77bcf86cd799439011
Authorization: Bearer <accessToken>
```

Success is HTTP `200` with `data: { "id": "<questionId>" }`. On success, remove that ID from both frontend lists.

## Example: double-click and delete

```js
async function moveToSelected(questionId, accessToken) {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/admin/questions/${questionId}/select`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );

  const body = await response.json();
  if (!response.ok) throw new Error(body.message || "Could not select question");

  setAllQuestions((items) => items.filter((item) => item.id !== questionId));
  setSelectedQuestions((items) => [
    body.data,
    ...items.filter((item) => item.id !== questionId)
  ]);
}

async function deleteQuestion(questionId, accessToken) {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/admin/questions/${questionId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );

  const body = await response.json();
  if (!response.ok) throw new Error(body.message || "Could not delete question");

  setAllQuestions((items) => items.filter((item) => item.id !== questionId));
  setSelectedQuestions((items) => items.filter((item) => item.id !== questionId));
}
```

For cookie authentication instead of bearer tokens, include `credentials: "include"` in `fetch` options.

## Error handling

The backend uses standard HTTP status codes and a JSON error response:

```json
{
  "success": false,
  "message": "Question not found",
  "errors": [],
  "data": null
}
```

- `400`: malformed request or question ID.
- `401`: missing, expired, or invalid admin access token.
- `404`: question or active room not found.
- `409`: question is not pending and cannot be moved to selected.
- `429`: public question-submission rate limit exceeded.
