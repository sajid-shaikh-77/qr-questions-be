# Question API

## Submit a question

`POST /api/v1/questions`

This endpoint is public for anonymous submissions. A matching active room slug must already exist. Send a text question, an audio data URL, or both:

```json
{
  "room": "room:main",
  "text": null,
  "audio": "data:audio/webm;base64,..."
}
```

For a text-only question, set `text` to a non-empty string and `audio` to `null`. The audio field must be a base64 audio data URL. The server accepts up to 900,000 characters of audio data and a 5,000-character text question; request bodies for this route are limited to 1 MB.

The server generates `id`, `createdAt`, and `status` (`pending`); client-supplied values for those fields are ignored. The response data uses the same structure as the sample. This route allows 10 submissions per IP per 15 minutes.

Successful requests return HTTP `201`:

```json
{
  "success": true,
  "data": {
    "id": "507f1f77bcf86cd799439011",
    "room": "room:main",
    "text": null,
    "audio": "data:audio/webm;base64,...",
    "createdAt": "2026-01-18T13:32:54.017Z",
    "status": "pending"
  },
  "message": "Question submitted successfully"
}
```

An invalid payload returns `400`; a room that does not exist or is inactive returns `404`; a rate-limited request returns `429`.

## Admin question queue

These authenticated question-management endpoints are mounted under `/api/v1/admin`.

### Get all pending questions

`GET /api/v1/admin/questions`

Send the access token returned by admin login as `Authorization: Bearer <accessToken>` or use the existing `accessToken` cookie. The response includes non-deleted questions with `status: "pending"`, newest first:

```json
{
  "success": true,
  "data": [
    {
      "id": "507f1f77bcf86cd799439011",
      "room": "room:main",
      "text": null,
      "audio": "data:audio/webm;base64,...",
      "createdAt": "2026-01-18T13:32:54.017Z",
      "status": "pending"
    },
    {
      "id": "507f1f77bcf86cd799439012",
      "room": "room:main",
      "text": "What is your name?",
      "audio": null,
      "createdAt": "2026-01-18T13:59:18.198Z",
      "status": "pending"
    }
  ],
  "message": "Questions fetched successfully"
}
```

Each item uses the sample's exact keys. `id` is the MongoDB question ID as a string, `room` is the related room's slug, and `audio` is the stored `audioUrl` (including a data URL when that is what was stored). After a question moves to selected, it no longer appears in this pending list.

### Get selected questions

`GET /api/v1/admin/questions/selected`

Returns non-deleted questions with `status: "reviewing"` in the same response structure.

### Move a question to selected

`PATCH /api/v1/admin/questions/:questionId/select`

Call this when the admin selects or double-clicks a pending question. The endpoint atomically changes its status from `pending` to `reviewing`; subsequent pending-list requests omit it and selected-list requests include it. Repeating the request for an already-selected question is idempotent.

```http
PATCH /api/v1/admin/questions/507f1f77bcf86cd799439011/select
Authorization: Bearer <accessToken>
```

An invalid ID returns `400`, a missing/deleted question returns `404`, and a question in another status returns `409`.

### Delete a question

`DELETE /api/v1/admin/questions/:questionId`

This permanently removes the question document from MongoDB. It is omitted from both pending and selected lists.

```http
DELETE /api/v1/admin/questions/507f1f77bcf86cd799439011
Authorization: Bearer <accessToken>
```

### Get one question

`GET /api/v1/admin/questions/:questionId`

Use the `id` from a list item:

```http
GET /api/v1/admin/questions/507f1f77bcf86cd799439011
Authorization: Bearer <accessToken>
```

The `data` value is one question object with the same six fields as the list. An invalid ID returns `400`; a valid ID with no matching non-deleted question returns `404`.
