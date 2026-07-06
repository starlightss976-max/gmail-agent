# Antigravity Mail - Campaign Distribution Intelligence

Antigravity Mail is a high-performance bulk email drafting and distribution dashboard designed for system administrators and email marketing teams. It integrates automated personalization, live campaign analytics, dynamic HTML template compilation, spam risk checks, and real-time delivery tracing via WebSockets.

---

## Technical Architecture

The application is structured into two main decoupled modules:
1. **Frontend (`frontend/`)**: React.js SPA initialized using Vite, styled dynamically with Tailwind CSS v4, utilizing Lucide Icons for high-fidelity aesthetics. Includes a custom real-time SVG charting engine and a secure WebSocket client connecting directly to the logging console.
2. **Backend (`backend/`)**: Node.js Express server + WebSocket server. Manages template parsing, click/open redirect-tracking, automatic username autopick mappings, rule-based spam check engine, and rate-limited mail queue distribution.
3. **Database**: Built on a SQLite (`data.db`) schema for fast configuration-free local execution, with production portability to PostgreSQL.

---

## Database Schema Design

The system runs on the following relational database schema:

### 1. `users`
Stores system administrators and client accounts.
- `id` (INTEGER, Primary Key)
- `username` (TEXT, Unique) - Login credential
- `email` (TEXT, Unique)
- `password` (TEXT) - Hashed password (Bcrypt)
- `role` (TEXT) - Account role (`admin`, `user`)
- `created_at` (DATETIME)

### 2. `sender_configs`
Maintains multiple SMTP or OAuth email provider connections.
- `id` (INTEGER, Primary Key)
- `name` (TEXT) - Sender name tag
- `email` (TEXT, Unique) - From address
- `provider` (TEXT) - Network type (`smtp`, `gmail`, `outlook`)
- `smtp_host` (TEXT) - Outgoing SMTP URL
- `smtp_port` (INTEGER) - Access port
- `smtp_secure` (INTEGER) - SSL/TLS flag (0 = false, 1 = true)
- `username` (TEXT) - Connection login
- `password` (TEXT) - Outgoing SMTP password
- `oauth_refresh_token` (TEXT) - Persistent OAuth key
- `oauth_access_token` (TEXT) - Runtime access session

### 3. `recipients`
Directory of target contacts with custom variable support.
- `id` (INTEGER, Primary Key)
- `name` (TEXT) - Full name
- `email` (TEXT, Unique) - Primary recipient key
- `company` (TEXT) - Associated organisation
- `username` (TEXT) - Auto-generated / picked username
- `extra_fields` (TEXT) - JSON payload string mapping custom tags (e.g. `{ "city": "London", "tier": "Pro" }`)
- `created_at` (DATETIME)

### 4. `username_mappings`
Auxiliary dictionary to record generated usernames and suggest duplicate variations.
- `id` (INTEGER, Primary Key)
- `email` (TEXT, Unique)
- `username` (TEXT, Unique)
- `variations` (TEXT) - JSON array of alternate configurations
- `created_at` (DATETIME)

### 5. `templates`
Email body blueprints containing variable slots.
- `id` (INTEGER, Primary Key)
- `name` (TEXT) - Reference identifier
- `subject` (TEXT) - Email subject line (supports placeholders)
- `body` (TEXT) - HTML markup containing personalization slots (`{name}`, `{username}`, etc.)
- `variables` (TEXT) - Comma-separated list of recognized tags
- `created_at` (DATETIME)

### 6. `campaigns`
Records of initialized email distribution jobs.
- `id` (INTEGER, Primary Key)
- `name` (TEXT) - Campaign title
- `sender_id` (INTEGER, Foreign Key) - Associated sender configuration
- `template_id` (INTEGER, Foreign Key) - Template base
- `status` (TEXT) - Status code (`draft`, `scheduled`, `sending`, `completed`, `failed`)
- `scheduled_at` (DATETIME)
- `sent_at` (DATETIME)
- `created_at` (DATETIME)

### 7. `email_history`
Granular record trace for every single email generated and dispatched.
- `id` (INTEGER, Primary Key)
- `campaign_id` (INTEGER, Foreign Key) - Source campaign
- `recipient_id` (INTEGER, Foreign Key) - Target recipient
- `recipient_email` (TEXT) - Dispatched address
- `recipient_name` (TEXT) - Recipient name
- `status` (TEXT) - Send status (`pending`, `sending`, `delivered`, `failed`, `opened`, `clicked`)
- `error_message` (TEXT) - Failure logs (if blocked)
- `tracking_id` (TEXT, Unique) - UUID tracking index
- `open_count` (INTEGER) - Total counts of opens
- `click_count` (INTEGER) - Total counts of clicked links
- `sent_at` (DATETIME)
- `opened_at` (DATETIME)
- `clicked_at` (DATETIME)

### 8. `activity_logs`
Audit logs recording admin actions.
- `id` (INTEGER, Primary Key)
- `user_id` (INTEGER, Foreign Key)
- `action` (TEXT) - Action identifier
- `details` (TEXT) - Payload descriptions
- `timestamp` (DATETIME)

---

## API Documentation

All routes require a `Bearer <token>` token in the `Authorization` header except public endpoints.

### Authentication Endpoints
* **`POST /api/auth/register`**: Registers a new administrator or manager.
  * **Payload**: `{ "username": "admin", "email": "admin@example.com", "password": "secure_password" }`
* **`POST /api/auth/login`**: Authenticates credentials and returns session token.
  * **Payload**: `{ "username": "admin", "password": "secure_password" }`
  * **Response**: `{ "token": "jwt_string", "user": { ... } }`
* **`GET /api/auth/me`**: Retrieves details of the currently signed-in user.

### Username Autopick & Recipient Directory
* **`POST /api/username/autopick`**: Generates a clean base username from an email prefix. If the username exists, checks database and generates multiple suffix suggestions.
  * **Payload**: `{ "email": "john.doe@company.com" }`
  * **Response**: `{ "username": "john.doe", "suggestions": ["john.doe1", "john.doe2"] }`
* **`GET /api/recipients`**: Fetches all active target recipients.
* **`POST /api/recipients`**: Saves a recipient profile, executing automated username mapping if none is supplied.
  * **Payload**: `{ "name": "Jane Doe", "email": "jane@example.com", "company": "Acme Corp", "username": "jane.doe", "extra_fields": { "role": "developer" } }`
* **`POST /api/recipients/import-csv`**: Handles CSV recipient database uploads via multipart form. Extracts dynamic headers automatically and converts them to tags.
* **`DELETE /api/recipients`**: Clears the entire directory database.

### Senders Configuration
* **`GET /api/senders`**: Lists all active SMTP and OAuth sender profiles.
* **`POST /api/senders`**: Establishes a sender configuration.
  * **Payload**: `{ "name": "Marketing team", "email": "newsletter@domain.com", "provider": "smtp", "smtp_host": "smtp.gmail.com", "smtp_port": 465, "smtp_secure": 1, "username": "newsletter@domain.com", "password": "pass" }`
* **`DELETE /api/senders/:id`**: Deletes a configured sender connection.
* **`GET /api/senders/oauth-url/:provider`**: Generates provider-specific authorization redirects (Gmail/Outlook).

### Templates Management
* **`GET /api/templates`**: Fetches all templates from the library.
* **`POST /api/templates`**: Adds a customized HTML email blueprint.
  * **Payload**: `{ "name": "Welcome", "subject": "Hi {name}!", "body": "HTML code...", "variables": "name,username" }`
* **`PUT /api/templates/:id`**: Updates an existing template body.
* **`DELETE /api/templates/:id`**: Deletes a template.

### Spam Checker Engine
* **`POST /api/spam-check`**: Validates a draft's subject and body content offline using keyword densities, link density, caps lock analysis, and punctuation checks. Returns score out of 10.
  * **Payload**: `{ "subject": "FREE BITCOINS URGENT!", "body": "Link: http://url.com" }`
  * **Response**: `{ "score": 4.5, "risk": "Medium", "reasons": ["Contains spam keyword \"free\" (+1.0 score)", "Contains spam keyword \"bitcoin\" (+1.2 score)", ...] }`

### Campaign Launcher & History
* **`POST /api/campaigns/send`**: Queues dynamic personalized emails, generates click redirects, appends invisible 1x1 pixels, and kicks off background sending.
  * **Payload**: `{ "name": "Summer Newsletter", "senderId": 1, "templateId": 1 }`
* **`GET /api/analytics/dashboard`**: Fetches metrics summaries (total sent, opens, clicks, bounce rate, etc.) and lists recent campaigns with individual statistics.
* **`GET /api/analytics/history`**: Retrieves all individual dispatch statuses and trace events.
* **`GET /api/analytics/audit-logs`**: Security activity logs list (Admin-only).

### Tracking System (Public)
* **`GET /api/track/open/:tracking_id`**: Invisible pixel endpoint tracking email opens. Increments open count and logs event.
* **`GET /api/track/click/:tracking_id`**: Link interceptor that logs the click event and immediately redirects the user to their target link.

### Direct Gmail Bulk Drafter Endpoints
* **`POST /api/gmail-drafter/connect`**: Establishes an IMAP connection to verify email and App Password.
  * **Payload**: `{ "email": "your.email@gmail.com", "appPassword": "xxxx xxxx xxxx xxxx" }`
* **`POST /api/gmail-drafter/count-drafts`**: Logs into the drafts folder and returns total count.
* **`POST /api/gmail-drafter/delete-all-drafts`**: Deletes all drafts in the drafts box folder.
* **`POST /api/gmail-drafter/create-drafts`**: Personalized generation queue mapping template, recipients and job variables, appending drafts sequentially to `[Gmail]/Drafts`.

---

## User Guide

### Step 1: Initialize Senders
1. Navigate to **Sender Connections**.
2. Click **Connect Gmail/Outlook OAuth** or input your SMTP credentials (Host, Port, Username, Password).
3. Click **Add Connection** to store the profile.

### Step 2: Build the Directory
1. Navigate to **Recipient Directory**.
2. To import in bulk, upload a `.csv` file. Ensure the CSV contains columns titled `name` and `email`. Any other column headers will automatically translate into custom template variables!
3. Alternatively, type details into the forms. The **Username Autopick** system will dynamically suggest unique handles as you type in emails.

### Step 3: Design Templates
1. Navigate to **Templates Library**.
2. Compose your subject and HTML body. Embed custom tags using braces (e.g. `{name}`, `{company}`, `{username}`).
3. Click **Analyze Spam Score** to evaluate your email templates against spam filters.
4. Preview the fully compiled email live by selecting a target user from the preview drop-down menu.

### Step 4: Launch and Trace Campaigns
1. Navigate to **Launch Campaign**.
2. Input a Campaign Name, choose your target Sender, and select your Template.
3. Click **Queue and Start Sending**.
4. The system will direct you back to the **Overview & Analytics** screen. Watch emails progress in real-time on the **Real-time Distribution Stream** console powered by WebSockets!

---

## Quick Start (Local Run Instructions)

### Prerequisites
- Node.js (v20+ or v26+) and npm installed.

### Execution Steps
1. Open a terminal in the root project folder.
2. Navigate to `/backend` and install dependencies:
   ```bash
   cd backend
   npm install
   ```
3. Start the Backend API:
   ```bash
   node server.js
   ```
   *Note: This automatically creates `backend/data.db` and configures the default admin account (username: `admin`, password: `admin123`).*

4. Open a second terminal window, navigate to `/frontend` and install dependencies:
   ```bash
   cd frontend
   npm install
   ```
5. Start the Frontend development server:
   ```bash
   npm run dev
   ```
6. Open your browser to `http://localhost:5173`. Click the Sun/Moon toggle to view dark/light dashboard layouts. Log in with the default administrator credentials:
   - **Username**: `admin`
   - **Password**: `admin123`

---

## Production Deployment (Docker Compose)

To deploy the entire production stack, run:
```bash
docker-compose up --build -d
```
This builds and initializes three containers:
1. `mail_agent_db`: A PostgreSQL server mapping pgdata volume.
2. `mail_agent_backend`: The Node server running on port 5000.
3. `mail_agent_frontend`: React compiled assets served by Nginx on port 80. Nginx handles the dynamic `/api` reverse proxies.
