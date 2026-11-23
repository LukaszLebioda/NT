```bash
brew services start postgresql@16
brew services stop postgresql@16

npm run dev:server # Terminal 1 (port 3000)
npm run dev:client # Terminal 2 (port 5173)

curl http://localhost:3000/health # server
curl http://localhost:5173 # client

npm run migrate
```

---

# PART 1: TECHNICAL FOUNDATIONS

#### What is an API?

**API (Application Programming Interface)** is a set of rules for how software talks to each other.

**REST API** is a popular style where:

- Each resource has a URL (e.g., `/api/novels`, `/api/novels/123`)
- You use HTTP methods to interact with resources
- Data is usually sent as JSON

**Example API endpoints:**

```

GET /api/novels — list all novels
POST /api/novels — create a novel
GET /api/novels/123 — get one specific novel
PUT /api/novels/123 — update a novel
DELETE /api/novels/123 — delete a novel

```

#### What is JSON?

**JSON (JavaScript Object Notation)** is a text format for data, like a lightweight spreadsheet.

**Example:**

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "author": "Stanisław Lem",
  "polishTitle": "Solaris",
  "originalTitle": "Solaris",
  "yearPublished": 1961,
  "genres": ["Science Fiction"],
  "isFavourite": true
}
```

**Key features:**

- Curly braces `{}` define objects
- Square brackets `[]` define arrays (lists)
- Strings use double quotes
- Numbers, booleans (true/false), and null don't use quotes

### Your NovelTracker Architecture

```
┌─────────────────┐         ┌─────────────────┐         ┌─────────────────┐
│   React App     │  HTTP   │   Express.js    │   SQL   │   PostgreSQL    │
│  (Frontend)     │ ──────> │   (Backend)     │ ──────> │   (Database)    │
│  Port 5173      │ <────── │   Port 3000     │ <────── │   Port 5432     │
└─────────────────┘         └─────────────────┘         └─────────────────┘
   User's Browser            Your Server                  Data Storage
```

**The flow when creating a novel:**

1. User fills out a form in React → clicks "Submit"
2. React sends HTTP POST to `http://localhost:3000/api/novels` with JSON data
3. Express receives the request, validates the data
4. Express sends SQL query to PostgreSQL: `INSERT INTO novels ...`
5. PostgreSQL saves the data, returns the new novel with an ID
6. Express sends JSON response back to React: `201 Created`
7. React shows success message to the user

### Hands-On Task: Explore NovelTracker Structure

```bash
# 1. Open your terminal and navigate to the project
cd /path/to/NovelTracker

# 2. Look at the project structure
tree -L 3 -I node_modules
# If tree is not installed: brew install tree

# 3. Read these files to understand what you have:
cat STATUS.md                  # Where the project is now (ALWAYS CHECK THIS FIRST)
cat README.md                  # What NovelTracker is
cat AGENTS.md                  # How the workflow works

# 4. Look at the specification
cat spec/features/novels/create-novel.feature
# This is written in Gherkin language (human-readable test scenarios)

# 5. Check what specs have been approved
cat spec/features/novels/create-novel.review.md
cat spec/features/novels/create-novel.design.md
```

### What to Observe

Look at the folder structure:

- **app/server/** — where backend code will live
- **app/client/** — where frontend code will live
- **app/tests/** — where tests will live
- **spec/** — where requirements and designs are documented

### Self-Check Questions

1. **What are the three main parts of a web application?**
   - Answer: Frontend (client), Backend (server), Database

2. **What does HTTP stand for and what is it used for?**
   - Answer: HyperText Transfer Protocol; it's how browsers and servers communicate

3. **What HTTP method would you use to create a new novel?**
   - Answer: POST

4. **In the create-novel.feature file, what fields does a novel require?**
   - Answer: Author, Polish title, Original title, Year of publishing, Genre(s)

5. **Why do we have both a Polish title and an Original title?**
   - Answer: Many novels are translated; we want to track both the original and Polish versions

---

## Phase 1: Local Development Environment

---

### Core Concepts

#### What is "Local Development"?

**Local** means on your own laptop/computer. Before deploying to the internet (production), you develop and test everything locally where:

- Changes are instant
- Mistakes don't affect real users
- You can experiment freely

#### What is Node.js and npm?

**Node.js** is JavaScript that runs on a server (not in a browser). JavaScript was originally only for browsers, but Node.js lets you write backend code in JavaScript.

**npm (Node Package Manager)** is a tool that:

- Installs libraries (code written by others) that your app needs
- These libraries are called "dependencies" or "packages"
- Tracks which versions you're using

**Example:** Instead of writing code to handle HTTP yourself, you install Express.js: `npm install express`

#### What is package.json?

This file lists your project's dependencies and scripts.

**Example package.json:**

```json
{
  "name": "noveltracker",
  "version": "1.0.0",
  "scripts": {
    "dev:server": "node app/server/src/index.js",
    "dev:client": "vite",
    "test:api": "newman run app/tests/api/novels.postman_collection.json"
  },
  "dependencies": {
    "express": "^4.18.0",
    "pg": "^8.11.0"
  }
}
```

**When you run `npm install`:**

- npm reads package.json
- Downloads all dependencies to a `node_modules/` folder
- Creates `package-lock.json` (exact versions used)

#### What are Environment Variables?

**Environment variables** are configuration values that change based on where your app runs.

**Example:**

- **Local:** Database at `localhost:5432`
- **Production:** Database at `prod-db.aws.com:5432`

**Instead of hardcoding:**

```javascript
const dbUrl = "postgresql://localhost:5432/noveltracker"; // BAD!
```

**Use environment variables:**

```javascript
const dbUrl = process.env.DATABASE_URL; // GOOD!
```

**Why?**

- Secrets (passwords, API keys) don't go in code
- Same code works in different environments
- You can change configuration without changing code

**The .env file:**

```
DATABASE_URL=postgresql://user:password@localhost:5432/noveltracker_dev
PORT=3000
JWT_SECRET=supersecretkey123
```

**IMPORTANT:** Never commit `.env` to git! Add it to `.gitignore`.

#### What are Ports?

A **port** is like a numbered door on your computer where a service listens for connections.

**Common ports:**

- **80** — HTTP (web servers)
- **443** — HTTPS (secure web servers)
- **5432** — PostgreSQL default
- **3000** — Common for Node.js apps
- **5173** — Vite (React development server)

**Why multiple ports?**
You can run multiple services on one computer. Each needs its own port so traffic goes to the right service.

#### What is PostgreSQL?

**PostgreSQL** (often called "Postgres") is a **relational database**.

**Relational means:**

- Data is organized in **tables** (like Excel sheets)
- Each table has **columns** (fields) and **rows** (records)
- Tables can relate to each other (hence "relational")

**Example tables for NovelTracker:**

**novels table:**
| id | author | polish_title | year_published |
|-----|--------|--------------|----------------|
| 123 | Stanisław Lem | Solaris | 1961 |
| 456 | Olga Tokarczuk | Prowadź swój pług... | 2009 |

**novel_genres table:**
| novel_id | genre |
|----------|-------|
| 123 | Science Fiction |
| 456 | Historical |
| 456 | Literary |

**Why two tables?**
One novel can have multiple genres. This design avoids duplication.

#### What are Database Migrations?

A **migration** is a versioned change to your database schema (structure).

**Example migration** (001_create_novels.sql):

```sql
CREATE TABLE novels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author VARCHAR(255) NOT NULL,
    polish_title VARCHAR(500) NOT NULL,
    original_title VARCHAR(500) NOT NULL,
    year_published INTEGER NOT NULL,
    picture_url VARCHAR(1000),
    description TEXT,
    is_favourite BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**Why use migrations?**

- Track database changes over time (like git for your schema)
- Apply changes to all environments consistently
- Can roll back if something goes wrong

### Hands-On Task: Get NovelTracker Running Locally

#### Step 1: Install Dependencies

```bash
# Navigate to your project
cd /path/to/NovelTracker

# Install all npm packages (this will take a few minutes)
npm install

# This creates node_modules/ folder with hundreds of libraries
# The workspace installs app/server, app/client, and app/tests together
```

**What's happening:**

- npm reads package.json from root, app/server/, app/client/, app/tests/
- Downloads all dependencies
- Creates one shared node_modules/ folder (workspace feature)

#### Step 2: Install and Configure PostgreSQL

```bash
# Install PostgreSQL (macOS)
brew install postgresql@15

# Start PostgreSQL as a background service
brew services start postgresql@15

# Check it's running
brew services list
# Should show: postgresql@15  started

# Create a database for NovelTracker
createdb noveltracker_dev

# Test connection
psql noveltracker_dev
# You should see a prompt: noveltracker_dev=#
# Type \q to quit
```

#### Step 3: Configure Environment Variables

```bash
# Copy the example file (note: it's in app/server/)
cp app/server/.env.example app/server/.env

# Open app/server/.env in your text editor
# Update these values:
DATABASE_URL=postgresql://YOUR_USERNAME@localhost:5432/noveltracker_dev
PORT=3000
NODE_ENV=development

# To find your PostgreSQL username:
whoami
# Use that as YOUR_USERNAME
```

#### Step 4: Run Database Migrations

```bash
# This creates the tables in PostgreSQL
npm run migrate

# Check the tables were created
psql noveltracker_dev
\dt
# Should show: novels, novel_genres, etc.
\q
```

#### Step 5: Start the Backend Server

```bash
# In one terminal window:
npm run dev:server

# You should see:
# Server listening on port 3000
# Connected to database

# Leave this running!
```

#### Step 6: Start the Frontend

```bash
# Open a NEW terminal window (keep the first one running)
# Navigate to the project again
cd /Users/llebioda/Desktop/Private/NovelTracker

# Start the frontend
npm run dev:client

# You should see:
# VITE v5.x.x  ready in 500 ms
# ➜  Local:   http://localhost:5173/

# Leave this running too!
```

#### Step 7: Test It's Working

```bash
# Open a THIRD terminal window

# Test the backend health endpoint
curl http://localhost:3000/health

# Should return: {"status":"ok"}

# Open your browser and visit:
# http://localhost:5173
# You should see the React app (currently just a scaffold)
# Note: The create-novel feature hasn't been implemented yet -
# that happens when you run /spec-implement novels/create-novel
```

### What to Observe

**Terminal 1 (backend):**

- Watch for log messages when requests come in
- If you see errors, read them carefully — they usually tell you what's wrong

**Terminal 2 (frontend):**

- Vite automatically reloads when you change code
- Watch for warnings or errors

**Browser:**

- Open DevTools (F12 or Cmd+Option+I on Mac)
- Go to Console tab — watch for errors
- Go to Network tab — see HTTP requests being made

**Database:**

```bash
# Connect to your database
psql noveltracker_dev

# List all tables
\dt

# See the structure of the novels table
\d novels

# Count how many novels exist (should be 0 right now)
SELECT COUNT(*) FROM novels;

# Exit
\q
```

### Common Problems and Solutions

**Problem:** "Port 3000 already in use"

```bash
# Find what's using the port
lsof -i :3000

# You'll see a PID (process ID)
# Kill it
kill -9 <PID>
```

**Problem:** "Database connection failed"

```bash
# Check PostgreSQL is running
brew services list

# If not started:
brew services start postgresql@15

# Check your DATABASE_URL in .env matches your username
```

**Problem:** "Cannot find module 'express'"

```bash
# npm install didn't complete
# Delete and reinstall
rm -rf node_modules package-lock.json
npm install
```

**Problem:** "Migration failed: table already exists"

```bash
# Drop all tables and start fresh
psql noveltracker_dev
DROP TABLE IF EXISTS novel_genres CASCADE;
DROP TABLE IF EXISTS novels CASCADE;
\q

# Run migrations again
npm run migrate
```

### Self-Check Questions

1. **What is the difference between local and production?**
   - Answer: Local is your laptop for development; production is the live server users access

2. **What does npm install do?**
   - Answer: Downloads all dependencies listed in package.json into node_modules/

3. **Why do we use environment variables instead of hardcoding configuration?**
   - Answer: To keep secrets out of code and use different values in different environments

4. **What is a port and why do we need different ports for backend (3000) and frontend (5173)?**
   - Answer: A port is a numbered connection point; different ports let multiple services run on one machine

5. **What is a database migration?**
   - Answer: A versioned file that makes changes to the database schema (creates/modifies tables)

6. **Why don't we commit .env to git?**
   - Answer: It contains secrets (passwords, API keys) that shouldn't be public

---

## Phase 2: Backend Development — Express.js and SQL

---

### Core Concepts

#### What is Express.js?

**Express.js** is a framework for building web servers in Node.js. It handles:

- Routing (which URL goes to which code)
- Request/response handling
- Middleware (functions that run before your route handlers)

**A simple Express app:**

```javascript
import express from "express";

const app = express();

// Route: when someone visits /hello, respond with text
app.get("/hello", (req, res) => {
  res.send("Hello, world!");
});

// Start the server
app.listen(3000, () => {
  console.log("Server running on port 3000");
});
```

#### REST API Principles

**REST (Representational State Transfer)** is a design pattern for APIs.

**Key principles:**

1. **Resources** — everything is a resource with a URL
   - `/api/novels` — collection of novels
   - `/api/novels/123` — specific novel

2. **HTTP methods** — use the right verb for the action
   - GET — read (doesn't change data)
   - POST — create
   - PUT — update (replace entire resource)
   - PATCH — update (change specific fields)
   - DELETE — remove

3. **Stateless** — each request contains all information needed
   - Don't rely on server memory between requests
   - Use tokens or sessions for authentication

4. **JSON responses** — return data in a standard format

**Good REST API design:**

```
GET    /api/novels           — List all novels
POST   /api/novels           — Create a novel
GET    /api/novels/123       — Get one novel
PUT    /api/novels/123       — Update a novel
DELETE /api/novels/123       — Delete a novel
GET    /api/novels?genre=SF  — Filter novels by genre
```

**Bad REST API design:**

```
GET    /api/getAllNovels
POST   /api/createNewNovel
GET    /api/novelById?id=123
POST   /api/updateNovel
POST   /api/deleteNovel
```

#### What is SQL?

**SQL (Structured Query Language)** is the language for talking to relational databases.

**Four main operations (CRUD):**

**1. CREATE (INSERT)**

```sql
INSERT INTO novels (author, polish_title, original_title, year_published)
VALUES ('Stanisław Lem', 'Solaris', 'Solaris', 1961);
```

**2. READ (SELECT)**

```sql
-- Get all novels
SELECT * FROM novels;

-- Get specific columns
SELECT author, polish_title FROM novels;

-- Filter with WHERE
SELECT * FROM novels WHERE year_published > 2000;

-- Order results
SELECT * FROM novels ORDER BY year_published DESC;

-- Limit results
SELECT * FROM novels LIMIT 10;

-- Count rows
SELECT COUNT(*) FROM novels;
```

**3. UPDATE**

```sql
UPDATE novels
SET description = 'A science fiction masterpiece'
WHERE id = '123';
```

**4. DELETE**

```sql
DELETE FROM novels WHERE id = '123';
```

**JOINs (combining tables):**

```sql
-- Get all novels with their genres
SELECT novels.polish_title, novel_genres.genre
FROM novels
JOIN novel_genres ON novels.id = novel_genres.novel_id
WHERE novels.author = 'Stanisław Lem';
```

#### SQL Data Types

**Common PostgreSQL data types:**

- **VARCHAR(n)** — text up to n characters (e.g., VARCHAR(255))
- **TEXT** — unlimited text
- **INTEGER** — whole number (-2B to +2B)
- **BOOLEAN** — true or false
- **TIMESTAMP** — date and time
- **UUID** — universally unique identifier (like `550e8400-e29b-41d4-a716-446655440000`)

**Why UUID for IDs?**

- Globally unique (no collisions even across databases)
- Hard to guess (security)
- Can generate in application code (don't need database to generate)

#### SQL Constraints

**NOT NULL** — field must have a value

```sql
author VARCHAR(255) NOT NULL
```

**UNIQUE** — no two rows can have the same value

```sql
email VARCHAR(255) UNIQUE
```

**PRIMARY KEY** — uniquely identifies each row

```sql
id UUID PRIMARY KEY
```

**FOREIGN KEY** — references another table

```sql
novel_id UUID REFERENCES novels(id)
```

**ON DELETE CASCADE** — when parent is deleted, delete children too

```sql
novel_id UUID REFERENCES novels(id) ON DELETE CASCADE
```

**DEFAULT** — value if none provided

```sql
is_favourite BOOLEAN DEFAULT FALSE
```

#### Parameterized Queries (Preventing SQL Injection)

**NEVER do this (vulnerable to SQL injection):**

```javascript
const query = `SELECT * FROM novels WHERE author = '${author}'`;
db.query(query);
```

**Why is this dangerous?**
If `author` is `'; DROP TABLE novels; --`, the query becomes:

```sql
SELECT * FROM novels WHERE author = ''; DROP TABLE novels; --'
```

This deletes your entire table!

**ALWAYS do this (safe):**

```javascript
const query = "SELECT * FROM novels WHERE author = $1";
db.query(query, [author]);
```

The `$1`, `$2`, etc. are **placeholders**. The database treats them as values, not SQL code.

#### Express Middleware

**Middleware** is a function that runs before your route handler.

**Example: JSON parsing middleware**

```javascript
app.use(express.json());
// Now req.body contains parsed JSON from requests
```

**Example: Logging middleware**

```javascript
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next(); // Pass to the next middleware/route
});
```

**Example: Error handling middleware**

```javascript
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "server_error" });
});
```

#### Error Responses

**Use consistent error format:**

```json
{
  "error": "validation_error",
  "message": "Author is required"
}
```

**Common error codes:**

- `validation_error` — client sent invalid data
- `not_found` — resource doesn't exist
- `unauthorized` — need to log in
- `forbidden` — logged in but not allowed
- `server_error` — something crashed

### Hands-On Task: Build the Novel Creation API

**⚠️ NOTE:** This section shows you HOW to build an API manually so you understand the concepts. In your actual workflow, **the `spec-implementer` agent will write this code for you** when you run `/spec-implement novels/create-novel`.

**Choose your path:**

- **Path A (Learning):** Follow these steps to build it yourself and learn
- **Path B (Agent-driven):** Skip to "What to Observe" and study the agent's output after running `/spec-implement`

#### Step 1: Create the Database Schema

Create a file: `app/server/migrations/001_create_novels.sql`

```sql
-- UUID extension (needed for gen_random_uuid)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Novels table
CREATE TABLE novels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author VARCHAR(255) NOT NULL,
    polish_title VARCHAR(500) NOT NULL,
    original_title VARCHAR(500) NOT NULL,
    year_published INTEGER NOT NULL,
    picture_url VARCHAR(1000),
    description TEXT DEFAULT '',
    is_favourite BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Genres table (many-to-many relationship)
CREATE TABLE novel_genres (
    novel_id UUID REFERENCES novels(id) ON DELETE CASCADE,
    genre VARCHAR(100) NOT NULL,
    PRIMARY KEY (novel_id, genre)
);

-- Indexes for performance
CREATE INDEX idx_novels_author ON novels(author);
CREATE INDEX idx_novels_year ON novels(year_published);
CREATE INDEX idx_novel_genres_novel_id ON novel_genres(novel_id);
```

Run the migration:

```bash
npm run migrate
```

#### Step 2: Create a Database Connection Module

Create a file: `app/server/src/db.js`

```javascript
import pg from "pg";

const { Pool } = pg;

// Create a connection pool
export const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20, // Maximum 20 connections
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Test connection on startup
db.query("SELECT NOW()", (err, res) => {
  if (err) {
    console.error("Database connection failed:", err);
    process.exit(1);
  }
  console.log("Connected to database at", res.rows[0].now);
});
```

**Why a connection pool?**

- Opening a database connection is slow
- A pool maintains multiple connections ready to use
- When you query, it uses an available connection
- Much faster than creating a connection per request

#### Step 3: Create the Novels Route

Create a file: `app/server/src/routes/novels.js`

```javascript
import express from "express";
import { db } from "../db.js";

const router = express.Router();

// POST /api/novels — Create a new novel
router.post("/novels", async (req, res) => {
  const start = Date.now();

  try {
    const { author, polishTitle, originalTitle, yearPublished, genres, description, isFavourite } = req.body;

    // Validation
    if (!author || !polishTitle || !originalTitle || !yearPublished || !genres) {
      return res.status(400).json({
        error: "validation_error",
        message: "Missing required fields: author, polishTitle, originalTitle, yearPublished, genres",
      });
    }

    if (!Array.isArray(genres) || genres.length === 0) {
      return res.status(400).json({
        error: "validation_error",
        message: "Genres must be a non-empty array",
      });
    }

    if (typeof yearPublished !== "number" || yearPublished < 1000 || yearPublished > 9999) {
      return res.status(400).json({
        error: "validation_error",
        message: "Year must be a 4-digit number between 1000 and 9999",
      });
    }

    // Start a transaction (all-or-nothing)
    await db.query("BEGIN");

    // Insert novel
    const novelResult = await db.query(
      `INSERT INTO novels (author, polish_title, original_title, year_published, description, is_favourite)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [author, polishTitle, originalTitle, yearPublished, description || "", isFavourite || false],
    );

    const novel = novelResult.rows[0];

    // Insert genres
    for (const genre of genres) {
      await db.query("INSERT INTO novel_genres (novel_id, genre) VALUES ($1, $2)", [novel.id, genre]);
    }

    // Commit transaction
    await db.query("COMMIT");

    // Log performance
    const duration = Date.now() - start;
    console.log(`Created novel ${novel.id} in ${duration}ms`);

    // Return the created novel
    res.status(201).json({
      id: novel.id,
      author: novel.author,
      polishTitle: novel.polish_title,
      originalTitle: novel.original_title,
      yearPublished: novel.year_published,
      description: novel.description,
      isFavourite: novel.is_favourite,
      genres,
      createdAt: novel.created_at,
    });
  } catch (err) {
    // Rollback transaction on error
    await db.query("ROLLBACK");

    console.error("Error creating novel:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to create novel",
    });
  }
});

// GET /api/novels/:id — Get a specific novel
router.get("/novels/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // Get novel
    const novelResult = await db.query("SELECT * FROM novels WHERE id = $1", [id]);

    if (novelResult.rows.length === 0) {
      return res.status(404).json({
        error: "not_found",
        message: "Novel not found",
      });
    }

    const novel = novelResult.rows[0];

    // Get genres
    const genresResult = await db.query("SELECT genre FROM novel_genres WHERE novel_id = $1", [id]);

    const genres = genresResult.rows.map((row) => row.genre);

    res.json({
      id: novel.id,
      author: novel.author,
      polishTitle: novel.polish_title,
      originalTitle: novel.original_title,
      yearPublished: novel.year_published,
      description: novel.description,
      isFavourite: novel.is_favourite,
      genres,
      createdAt: novel.created_at,
    });
  } catch (err) {
    console.error("Error fetching novel:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to fetch novel",
    });
  }
});

export default router;
```

#### Step 4: Wire Up the Routes in Main App

Modify `app/server/src/index.js`:

```javascript
import express from "express";
import cors from "cors";
import novelsRouter from "./routes/novels.js";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors()); // Allow frontend to call backend
app.use(express.json()); // Parse JSON bodies

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// Mount routes
app.use("/api", novelsRouter);

// Error handler (must be last)
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({
    error: "server_error",
    message: "An unexpected error occurred",
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
```

#### Step 5: Test with curl

```bash
# Create a novel
curl -X POST http://localhost:3000/api/novels \
  -H "Content-Type: application/json" \
  -d '{
    "author": "Stanisław Lem",
    "polishTitle": "Solaris",
    "originalTitle": "Solaris",
    "yearPublished": 1961,
    "genres": ["Science Fiction"],
    "description": "A psychologist is sent to a space station orbiting a planet called Solaris.",
    "isFavourite": true
  }'

# Should return 201 with the created novel including an ID

# Get the novel (replace <ID> with the returned ID)
curl http://localhost:3000/api/novels/<ID>

# Try invalid data (missing author)
curl -X POST http://localhost:3000/api/novels \
  -H "Content-Type: application/json" \
  -d '{
    "polishTitle": "Test"
  }'

# Should return 400 with validation error
```

### What to Observe

**In the terminal running the server:**

- Watch for log messages showing requests
- Note the timing (Created novel ... in XXms)

**In PostgreSQL:**

```bash
psql noveltracker_dev

-- See the novels
SELECT * FROM novels;

-- See the genres
SELECT * FROM novel_genres;

-- See novels with their genres (JOIN)
SELECT n.polish_title, ng.genre
FROM novels n
JOIN novel_genres ng ON n.id = ng.novel_id;

\q
```

**Test the transaction:**

```bash
# Manually break the second INSERT to see rollback
# Modify novels.js to have a syntax error in the genre INSERT
# Try creating a novel — it should fail and not create the novel either
```

### Self-Check Questions

1. **What is the difference between GET and POST?**
   - Answer: GET retrieves data (read-only); POST creates new data

2. **What are the four main SQL operations?**
   - Answer: SELECT (read), INSERT (create), UPDATE (modify), DELETE (remove)

3. **Why do we use $1, $2 in SQL queries instead of string concatenation?**
   - Answer: To prevent SQL injection attacks; placeholders treat input as data, not code

4. **What is a database transaction?**
   - Answer: A group of queries that either all succeed or all fail (all-or-nothing)

5. **Why do we have two tables (novels and novel_genres) instead of one?**
   - Answer: One novel can have multiple genres; this avoids duplicating novel data

6. **What HTTP status code should you return when creating a resource?**
   - Answer: 201 Created

7. **What is middleware in Express?**
   - Answer: A function that runs before route handlers, used for parsing, logging, auth, etc.

---

## Phase 3: Frontend Development — React Basics

---

### Core Concepts

#### What is React?

**React** is a JavaScript library for building user interfaces. Created by Facebook, it's used by companies like Netflix, Airbnb, and Instagram.

**Key idea:** Build UIs from **components** (reusable pieces).

**Example:** A novel card is a component. You can reuse it to show many novels.

```jsx
<NovelCard title="Solaris" author="Stanisław Lem" />
<NovelCard title="Drive Your Plow..." author="Olga Tokarczuk" />
```

#### JSX (JavaScript + HTML)

React uses **JSX**, which looks like HTML but is actually JavaScript.

```jsx
// This JSX:
const element = <h1>Hello, world!</h1>;

// Compiles to this JavaScript:
const element = React.createElement("h1", null, "Hello, world!");
```

**Rules:**

- Use `className` instead of `class` (class is a JavaScript keyword)
- Use `htmlFor` instead of `for`
- Close all tags (even `<img />` and `<br />`)
- JavaScript expressions go in curly braces `{}`

**Example:**

```jsx
const name = "Stanisław";
const element = <h1>Hello, {name}!</h1>;
// Renders: <h1>Hello, Stanisław!</h1>
```

#### Components

A **component** is a function that returns JSX.

**Simple component:**

```jsx
function Welcome() {
  return <h1>Welcome to NovelTracker!</h1>;
}
```

**Component with props (parameters):**

```jsx
function NovelCard(props) {
  return (
    <div className="novel-card">
      <h2>{props.title}</h2>
      <p>by {props.author}</p>
    </div>
  );
}

// Use it:
<NovelCard title="Solaris" author="Stanisław Lem" />;
```

**Modern syntax (destructuring props):**

```jsx
function NovelCard({ title, author }) {
  return (
    <div className="novel-card">
      <h2>{title}</h2>
      <p>by {author}</p>
    </div>
  );
}
```

#### State (useState Hook)

**State** is data that changes over time.

```jsx
import { useState } from "react";

function Counter() {
  // Declare state variable "count" with initial value 0
  const [count, setCount] = useState(0);

  return (
    <div>
      <p>Count: {count}</p>
      <button onClick={() => setCount(count + 1)}>Increment</button>
    </div>
  );
}
```

**How it works:**

1. `useState(0)` returns an array: `[currentValue, functionToUpdateIt]`
2. We destructure it: `const [count, setCount] = ...`
3. When you call `setCount(newValue)`, React re-renders the component

**Why not just use a regular variable?**

```jsx
// This WON'T work:
let count = 0;
count++; // Changes the variable but React doesn't re-render!
```

React only re-renders when you call a state setter function.

#### Forms in React

**Controlled components** — React controls the form input.

```jsx
function NovelForm() {
  const [author, setAuthor] = useState("");
  const [title, setTitle] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault(); // Don't reload the page!
    console.log("Submitted:", { author, title });
  };

  return (
    <form onSubmit={handleSubmit}>
      <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author" />
      <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <button type="submit">Submit</button>
    </form>
  );
}
```

**How it works:**

1. User types in the input
2. `onChange` fires, calling `setAuthor(newValue)`
3. React re-renders with the new value
4. The input shows the new value

This is a **two-way binding** — React state ↔ input value.

#### Making API Calls (fetch)

**fetch** is the browser API for making HTTP requests.

```jsx
import { useState } from "react";

function NovelForm() {
  const [author, setAuthor] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch("http://localhost:3000/api/novels", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          author,
          polishTitle: title,
          originalTitle: title,
          yearPublished: 2000,
          genres: ["Fiction"],
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Failed to create novel");
      }

      const novel = await response.json();
      console.log("Created novel:", novel);
      setSuccess(true);
      setAuthor(""); // Clear form
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error">{error}</div>}
      {success && <div className="success">Novel created!</div>}
      {/* form fields... */}
    </form>
  );
}
```

**async/await explained:**

- `fetch()` returns a **Promise** (represents future value)
- `await` waits for the Promise to resolve
- `async` function can use `await`

**Without async/await (callback hell):**

```javascript
fetch(url)
  .then((response) => response.json())
  .then((data) => console.log(data))
  .catch((err) => console.error(err));
```

**With async/await (much cleaner):**

```javascript
try {
  const response = await fetch(url);
  const data = await response.json();
  console.log(data);
} catch (err) {
  console.error(err);
}
```

#### Effects (useEffect Hook)

**useEffect** runs side effects (code that affects things outside React).

```jsx
import { useState, useEffect } from "react";

function NovelList() {
  const [novels, setNovels] = useState([]);

  // Fetch novels when component mounts
  useEffect(() => {
    async function fetchNovels() {
      const response = await fetch("http://localhost:3000/api/novels");
      const data = await response.json();
      setNovels(data);
    }

    fetchNovels();
  }, []); // Empty array = run once on mount

  return (
    <ul>
      {novels.map((novel) => (
        <li key={novel.id}>{novel.title}</li>
      ))}
    </ul>
  );
}
```

**useEffect dependency array:**

- `[]` — run once when component mounts
- `[count]` — run when `count` changes
- No array — run after every render (usually too often!)

### Hands-On Task: Build the Novel Creation Form

#### Step 1: Create the Form Component

Create: `app/client/src/components/NovelForm.jsx`

```jsx
import { useState } from "react";

function NovelForm() {
  // Form state
  const [formData, setFormData] = useState({
    author: "",
    polishTitle: "",
    originalTitle: "",
    yearPublished: "",
    genres: [],
    description: "",
    isFavourite: false,
  });

  // UI state
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  // Available genres (predefined list)
  const availableGenres = [
    "Fantasy",
    "Science Fiction",
    "Horror",
    "Thriller",
    "Mystery",
    "Crime",
    "Romance",
    "Historical",
    "Adventure",
    "Literary",
    "Drama",
    "Poetry",
    "Non-fiction",
    "Biography",
    "Other",
  ];

  // Handle text input changes
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  // Handle genre selection
  const handleGenreToggle = (genre) => {
    setFormData((prev) => {
      const genres = prev.genres.includes(genre)
        ? prev.genres.filter((g) => g !== genre) // Remove
        : [...prev.genres, genre]; // Add
      return { ...prev, genres };
    });
  };

  // Handle form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setLoading(true);

    // Validation
    if (!formData.author) {
      setError("Author is required");
      setLoading(false);
      return;
    }

    if (!formData.polishTitle) {
      setError("Polish title is required");
      setLoading(false);
      return;
    }

    if (!formData.originalTitle) {
      setError("Original title is required");
      setLoading(false);
      return;
    }

    const year = parseInt(formData.yearPublished);
    if (!year || year < 1000 || year > 9999) {
      setError("Year must be a 4-digit number between 1000 and 9999");
      setLoading(false);
      return;
    }

    if (formData.genres.length === 0) {
      setError("Please select at least one genre");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("http://localhost:3000/api/novels", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          author: formData.author,
          polishTitle: formData.polishTitle,
          originalTitle: formData.originalTitle,
          yearPublished: year,
          genres: formData.genres,
          description: formData.description,
          isFavourite: formData.isFavourite,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Failed to create novel");
      }

      const novel = await response.json();
      console.log("Created novel:", novel);

      setSuccess(true);

      // Reset form
      setFormData({
        author: "",
        polishTitle: "",
        originalTitle: "",
        yearPublished: "",
        genres: [],
        description: "",
        isFavourite: false,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="novel-form">
      <h2>Add a Novel</h2>

      {error && <div className="alert alert-error">{error}</div>}

      {success && <div className="alert alert-success">Novel created successfully!</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="author">Author *</label>
          <input type="text" id="author" name="author" value={formData.author} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label htmlFor="polishTitle">Polish Title *</label>
          <input type="text" id="polishTitle" name="polishTitle" value={formData.polishTitle} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label htmlFor="originalTitle">Original Title *</label>
          <input type="text" id="originalTitle" name="originalTitle" value={formData.originalTitle} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label htmlFor="yearPublished">Year Published *</label>
          <input
            type="number"
            id="yearPublished"
            name="yearPublished"
            value={formData.yearPublished}
            onChange={handleChange}
            min="1000"
            max="9999"
            required
          />
        </div>

        <div className="form-group">
          <label>Genres * (select at least one)</label>
          <div className="genre-list">
            {availableGenres.map((genre) => (
              <label key={genre} className="genre-checkbox">
                <input type="checkbox" checked={formData.genres.includes(genre)} onChange={() => handleGenreToggle(genre)} />
                {genre}
              </label>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="description">Description (optional)</label>
          <textarea id="description" name="description" value={formData.description} onChange={handleChange} rows="4" />
        </div>

        <div className="form-group">
          <label className="checkbox-label">
            <input type="checkbox" name="isFavourite" checked={formData.isFavourite} onChange={handleChange} />
            Mark as favourite
          </label>
        </div>

        <button type="submit" disabled={loading}>
          {loading ? "Creating..." : "Add Novel"}
        </button>
      </form>
    </div>
  );
}

export default NovelForm;
```

#### Step 2: Add Basic Styling

Create: `app/client/src/components/NovelForm.css`

```css
.novel-form {
  max-width: 600px;
  margin: 0 auto;
  padding: 20px;
}

.form-group {
  margin-bottom: 20px;
}

.form-group label {
  display: block;
  font-weight: bold;
  margin-bottom: 5px;
}

.form-group input[type="text"],
.form-group input[type="number"],
.form-group textarea {
  width: 100%;
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
}

.genre-list {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  margin-top: 10px;
}

.genre-checkbox {
  display: flex;
  align-items: center;
  font-weight: normal;
}

.genre-checkbox input {
  margin-right: 5px;
}

.checkbox-label {
  font-weight: normal !important;
  cursor: pointer;
}

button[type="submit"] {
  background-color: #007bff;
  color: white;
  padding: 10px 20px;
  border: none;
  border-radius: 4px;
  font-size: 16px;
  cursor: pointer;
}

button[type="submit"]:hover {
  background-color: #0056b3;
}

button[type="submit"]:disabled {
  background-color: #ccc;
  cursor: not-allowed;
}

.alert {
  padding: 12px;
  margin-bottom: 20px;
  border-radius: 4px;
}

.alert-error {
  background-color: #f8d7da;
  color: #721c24;
  border: 1px solid #f5c6cb;
}

.alert-success {
  background-color: #d4edda;
  color: #155724;
  border: 1px solid #c3e6cb;
}
```

#### Step 3: Use the Component in Your App

Modify: `app/client/src/App.jsx`

```jsx
import NovelForm from "./components/NovelForm";
import "./components/NovelForm.css";

function App() {
  return (
    <div className="App">
      <header>
        <h1>NovelTracker</h1>
        <p>Track your favorite novels</p>
      </header>

      <main>
        <NovelForm />
      </main>
    </div>
  );
}

export default App;
```

#### Step 4: Test the Form

```bash
# Make sure backend is running
npm run dev:server

# Make sure frontend is running
npm run dev:client

# Open browser to http://localhost:5173
```

**Test cases:**

1. Fill out all required fields → submit → should succeed
2. Leave author empty → submit → should show error
3. Enter invalid year (999 or 10000) → should show error
4. Select no genres → should show error
5. Submit valid data → check PostgreSQL to see the novel was created

### What to Observe

**Browser DevTools (F12):**

**Console tab:**

- Watch for the "Created novel: ..." log
- Check for errors (red text)

**Network tab:**

- Click on the POST request to /api/novels
- See the request payload (what you sent)
- See the response (what the server returned)
- Check the status code (should be 201)

**React DevTools (install browser extension):**

- See component hierarchy
- Inspect state values in real-time
- Watch state updates as you type

**Database:**

```bash
psql noveltracker_dev
SELECT * FROM novels ORDER BY created_at DESC LIMIT 5;
\q
```

### Self-Check Questions

1. **What is JSX?**
   - Answer: JavaScript XML, syntax that looks like HTML but is actually JavaScript

2. **What is the difference between props and state?**
   - Answer: Props are passed from parent to child (immutable); state is internal to a component (mutable)

3. **Why do we use useState instead of regular variables?**
   - Answer: React only re-renders when state changes via setState; regular variables don't trigger re-renders

4. **What does e.preventDefault() do in a form submit handler?**
   - Answer: Prevents the default browser behavior of reloading the page on form submission

5. **What is the difference between controlled and uncontrolled components?**
   - Answer: Controlled = React manages input value via state; Uncontrolled = DOM manages value

6. **Why do we use async/await with fetch?**
   - Answer: fetch returns a Promise; async/await makes asynchronous code look synchronous and easier to read

---

## Phase 4: Testing — Automated Quality Assurance

---

# WORKFLOW: Let Agents Build the Feature

> **You've completed Phases 0-3!** Now it's time to let AI agents write the code.

**Next action:** Run `/spec-test novels/create-novel`

**Prerequisites:**

- ✅ `npm install` completed
- ✅ PostgreSQL running with `noveltracker_dev` database created
- ✅ `app/server/.env` configured with DATABASE_URL

#### Step 2.1: Let spec-tester Agent Build Tests

**BEFORE STARTING:** Check `STATUS.md` to confirm you're at the testing stage.

```bash
# In Kilo chat:
/spec-test novels/create-novel
```

**What the agent does:**

1. Reads `spec/features/novels/create-novel.feature`
2. Reads `spec/features/novels/create-novel.design.md`
3. Writes Playwright tests (E2E) to `app/tests/e2e/`
4. Writes Newman tests (API) to `app/tests/api/`
5. Updates `STATUS.md` to mark testing ✅

**What you do:**

1. **FIRST:** Read Phase 4 (below) to understand what tests are
2. **THEN:** Run `/spec-test novels/create-novel` and watch the agent
3. **AFTER:** Run the tests to see them fail (red phase):
   ```bash
   npm run test:api
   npm run test:e2e
   ```
4. **Study the generated tests** — compare them to what Phase 4 explains
5. Ask yourself: "Do I understand why these tests exist?"

**Learning outcome:** You understand TDD (Test-Driven Development) by seeing it in action.

**Estimated time:** 2 days (reading Phase 4 + running agent + studying output)

---

#### Step 2.2: Let spec-implementer Agent Build the Feature

**BEFORE STARTING:** Check `STATUS.md` to confirm tests are written and failing.

```bash
# In Kilo chat:
/spec-implement novels/create-novel
```

**What the agent does:**

1. Reads the design doc and failing tests
2. Writes backend code (`app/server/src/routes/novels.js`)
3. Writes database migrations (`app/server/migrations/`)
4. Writes frontend code (`app/client/src/components/NovelForm.jsx`)
5. Runs tests until they pass (green phase)
6. Updates `STATUS.md` to mark implementation ✅

**What you do:**

1. **FIRST:** Read Phases 2-3 (below) to understand Express and React
2. **THEN:** Run `/spec-implement novels/create-novel` and watch
3. **AFTER:** Review the generated code:

   ```bash
   # Backend
   cat app/server/src/routes/novels.js

   # Frontend
   cat app/client/src/components/NovelForm.jsx

   # Migration
   cat app/server/migrations/001_create_novels.sql
   ```

4. **Compare** agent's code to the examples in Phases 2-3
5. **Ask questions:** "Why did the agent do it this way?"
6. **Test manually:**
   ```bash
   npm run dev:server
   npm run dev:client
   # Open browser, create a novel
   ```
7. **Verify tests pass:**
   ```bash
   npm run test:api
   npm run test:e2e
   ```

**Learning outcome:** You understand backend/frontend by studying working code.

**Estimated time:** 3 days (reading Phases 2-3 + running agent + studying code)

**Status after this stage:**

```
| Domain | Feature      | analysed | critiqued | designed | tested (red) | implemented |
| novels | create-novel | ✅       | ✅        | ✅       | ✅           | ✅          |
```

---

### Stage 3: Version Control (Learning Track)

**Goal:** Learn Git while committing the agent's work

**Follow Phase 5 (Git) in LEARNING_PLAN.md:**

```bash
# 1. See what the agents built
git status
git diff

# 2. Create a feature branch
git checkout -b feature/create-novel

# 3. Commit the work
git add app/server/src/routes/novels.js
git add app/server/migrations/
git add app/client/src/components/NovelForm.jsx
git add app/tests/

git commit -m "feat: implement create-novel feature

- Add POST /api/novels endpoint
- Add NovelForm React component
- Add Playwright and Newman tests
- All tests passing

Generated by spec-tester and spec-implementer agents"

# 4. Merge to main
git checkout main
git merge feature/create-novel

# 5. Push to remote (if you have one)
git push origin main
```

**Learning outcome:** You understand Git by using it with real code.

**Estimated time:** 1 day

---

### Stage 4: Containerization (Learning Track)

**Goal:** Learn Docker and containerize the agent's work

**Follow Phase 6 (Docker) in LEARNING_PLAN.md:**

**What you do:**

1. **Read Phase 6** to understand Docker concepts
2. **Study the existing Dockerfiles** (already in your project):
   ```bash
   cat app/docker/Dockerfile.server
   cat app/docker/Dockerfile.client
   cat app/docker/docker-compose.yml
   ```
3. **Build and run containers:**
   ```bash
   docker-compose -f app/docker/docker-compose.yml build
   docker-compose -f app/docker/docker-compose.yml up
   ```
4. **Test containerized app:**
   ```bash
   curl http://localhost:3000/health
   # Open http://localhost:5173
   ```
5. **Experiment:**
   - Stop containers
   - Change something
   - Rebuild
   - See the changes

**Learning outcome:** You understand Docker and can containerize any application.

**Estimated time:** 2 days

---

### Stage 5: CI/CD Pipeline (Learning Track)

**Goal:** Learn Jenkins and automate testing/deployment

**Follow Phase 7 (Jenkins) in LEARNING_PLAN.md:**

**What you do:**

1. **Read Phase 7** to understand CI/CD
2. **Study the existing Jenkinsfile** (already in your project):
   ```bash
   cat app/jenkins/Jenkinsfile
   ```
3. **Install Jenkins locally:**
   ```bash
   brew install jenkins-lts
   brew services start jenkins-lts
   ```
4. **Create a pipeline** that:
   - Runs `npm run test:api`
   - Runs `npm run test:e2e`
   - Builds Docker images
   - (Later) Deploys to AWS
5. **Watch it run** every time you push code

**Learning outcome:** You understand CI/CD and can set up automated pipelines.

**Estimated time:** 3 days

---

### Stage 6: Deploy to AWS (Learning Track)

**Goal:** Get NovelTracker running on the internet

**Follow Phase 8 (AWS) in LEARNING_PLAN.md:**

**What you do:**

1. **Read Phase 8** to understand cloud hosting
2. **Create AWS account** (free tier)
3. **Launch EC2 instance**
4. **Deploy the agent-built application:**
   ```bash
   # On EC2:
   git clone your-repo
   docker-compose up -d
   ```
5. **Test:** Visit http://your-ec2-ip:3000

**Learning outcome:** You understand cloud hosting and can deploy applications.

**Estimated time:** 3 days

---

### Stage 7: Add HTTPS (Learning Track)

**Goal:** Make the site secure with a custom domain

**Follow Phase 9 (HTTPS) in LEARNING_PLAN.md:**

**What you do:**

1. **Read Phase 9** to understand SSL/TLS
2. **Buy a domain:** `noveltracker.com` (~$12/year)
3. **Point DNS to EC2**
4. **Install Nginx and Certbot**
5. **Get free SSL certificate**
6. **Test:** Visit https://noveltracker.com 🔒

**Learning outcome:** You understand HTTPS and can secure any website.

**Estimated time:** 1 day

**After this stage:**

- ✅ NovelTracker is live on the internet
- ✅ Secured with HTTPS
- ✅ You understand the full stack

---

### Stage 8: Add Authentication Feature (Mix Both Tracks)

**Goal:** Add user login using agents + learning

**Step 8.1: Specify the Feature (Do This Yourself)**

Write a plain-language description:

```
I want users to log in to NovelTracker.

Required:
- Registration page (email, password)
- Login page (email, password)
- Logout button
- Each user sees only their own novels

Security:
- Passwords must be hashed (bcrypt)
- Use JWT tokens or sessions
- Logged-out users cannot create novels
```

**Step 8.2: Let Agents Design and Build**

```bash
# Run the pipeline:
/spec-analyse auth
/spec-critique auth/register
/spec-critique auth/login
/spec-design auth/register
/spec-design auth/login
/spec-test auth/register
/spec-implement auth/register
# ... etc.
```

**Step 8.3: Learn Authentication Concepts**

**Follow Phase 10 (Authentication) in LEARNING_PLAN.md:**

- Read the concepts
- Study the agent-generated code
- Understand JWT vs sessions
- Understand password hashing

**Learning outcome:** You understand authentication by seeing agents implement it.

**Estimated time:** 1 week

---

### Stage 9: Advanced Topics (Choose What Interests You)

Now you can pick and choose from the learning guide:

**Phase 11 (Kubernetes):** If you want to scale to many servers
**Phase 12 (ArgoCD):** If you want GitOps deployment
**Phase 13 (Grafana):** If you want monitoring dashboards
**Phase 14 (Load Balancing):** If you expect high traffic
**Phase 15 (Database Replication):** If you need high availability
**Phase 16 (Microservices, Redis, WebSockets):** If you want real-time features
**Phase 17 (Security):** If you want to harden the application

**For each topic:**

1. **Read the phase** in LEARNING_PLAN.md
2. **Decide if you need it** for NovelTracker
3. **If yes:** Follow the hands-on task
4. **If no:** Skip it (you can always come back)

---

### Stage 10: Document Your Team's Knowledge (SKILLS.md)

**Goal:** Create a living document of your team's expertise and best practices

#### What is SKILLS.md?

**SKILLS.md** is a team-maintained document that captures:

- Technical skills team members have
- Best practices discovered during development
- Common patterns used in NovelTracker
- Solutions to problems you've solved
- Quick reference guides for your stack

**Think of it as:** Your team's internal wiki or playbook.

#### When to Introduce SKILLS.md

**Add it after:**

- ✅ You've built 2-3 features with agents
- ✅ You've deployed to production at least once
- ✅ You've encountered and solved some problems
- ✅ Your team has at least 3 people working on the project

**Don't add it:**

- ❌ On day 1 (you don't know what skills you need yet)
- ❌ When working alone (just use this guide)
- ❌ Before understanding your own stack

#### What to Include in SKILLS.md

**Example structure:**

```markdown
# NovelTracker Team Skills & Best Practices

## Team Members & Expertise

| Name        | Role      | Skills                       | Focus Area      |
| ----------- | --------- | ---------------------------- | --------------- |
| You         | PM/Tester | Testing, Jenkins, AWS basics | QA, DevOps      |
| Developer 1 | Backend   | Node.js, PostgreSQL          | API development |
| Developer 2 | Frontend  | React, CSS                   | UI/UX           |

## Stack Overview

- **Backend:** Express.js (Node.js)
- **Frontend:** React with Vite
- **Database:** PostgreSQL 15 with read replicas
- **Deployment:** Docker → Jenkins → AWS EC2
- **Monitoring:** Grafana + Prometheus

## Common Patterns We Use

### 1. Error Handling

All API routes use this pattern:
\`\`\`javascript
try {
// Business logic
res.json(result);
} catch (err) {
console.error('Context:', err);
res.status(500).json({
error: 'snake_case_code',
message: 'User-friendly message'
});
}
\`\`\`

### 2. Database Queries

Always use parameterized queries:
\`\`\`javascript
// GOOD
db.query('SELECT \* FROM novels WHERE id = $1', [id]);

// NEVER
db.query(\`SELECT \* FROM novels WHERE id = '\${id}'\`);
\`\`\`

### 3. React Components

Prefer functional components with hooks:
\`\`\`javascript
function NovelCard({ novel }) {
const [expanded, setExpanded] = useState(false);
// ...
}
\`\`\`

## Solutions to Common Problems

### Problem: Tests failing in Jenkins but passing locally

**Solution:** Environment variables missing in Jenkins

1. Check Jenkins credentials
2. Add to Jenkinsfile: `environment { DATABASE_URL = credentials('db-url') }`
3. Verify in Jenkins console output

### Problem: High database load during peak hours

**Solution:** We added Redis caching (Phase 16)

- Cache GET requests for 5 minutes
- Invalidate on POST/PUT/DELETE
- Reduced DB load by 70%

### Problem: Slow Docker builds

**Solution:** Multi-stage builds + layer caching

- Copy package.json first (cached when unchanged)
- Use .dockerignore to exclude node_modules
- Build time: 5 min → 30 sec

## Quick Reference

### Local Development

\`\`\`bash
npm install # Install all workspaces
npm run dev:server # Start backend (port 3000)
npm run dev:client # Start frontend (port 5173)
npm run test:api # Run API tests
npm run test:e2e # Run E2E tests
\`\`\`

### Deployment

\`\`\`bash
git push origin main # Triggers Jenkins

# Jenkins runs tests → builds Docker → deploys to staging

# Manual approval needed for production deploy

\`\`\`

### Database

\`\`\`bash
npm run migrate # Run migrations
psql -d noveltracker # Connect to local DB
psql -h prod-db -d noveltracker # Connect to production
\`\`\`

### Useful Commands

\`\`\`bash

# Check logs

docker logs noveltracker-server -f

# Restart service

docker restart noveltracker-server

# Scale replicas

kubectl scale deployment noveltracker-server --replicas=5

# Check metrics

curl http://localhost:3000/metrics
\`\`\`

## When to Update This Document

✅ **Add entries when:**

- You solve a tricky problem
- You establish a new pattern
- A new team member joins
- You adopt a new technology

❌ **Don't add:**

- Obvious things (already in LEARNING_GUIDE.md)
- One-off hacks (should be fixed, not documented)
- Temporary workarounds

## Learning Resources

- **This project:** See LEARNING_GUIDE.md for complete technical education
- **Our workflow:** See AGENTS.md for the spec-driven pipeline
- **Current status:** See STATUS.md for what's being worked on
```

#### How to Maintain SKILLS.md

**Weekly reviews (5-10 minutes):**

1. Did we solve any new problems?
2. Did we establish any new patterns?
3. Are there questions new team members keep asking?
4. Add them to SKILLS.md

**Monthly updates (30 minutes):**

1. Review what changed in the last month
2. Update team skills table
3. Remove outdated entries
4. Reorganize if getting too long

**Version control:**

- Keep SKILLS.md in Git (like any code)
- Review changes in PRs
- Everyone can contribute

#### SKILLS.md vs LEARNING_GUIDE.md

**LEARNING_GUIDE.md (this document):**

- Complete technical education
- Generic knowledge (applies to any project)
- For learning from scratch
- Read once, reference occasionally

**SKILLS.md:**

- NovelTracker-specific knowledge
- Your team's decisions and patterns
- For daily work
- Read frequently, update continuously

**Example differences:**

| Topic    | LEARNING_GUIDE.md               | SKILLS.md                                |
| -------- | ------------------------------- | ---------------------------------------- |
| React    | Explains hooks, state, props    | "We always use Zustand for global state" |
| Testing  | Complete Playwright tutorial    | "Run E2E tests before every deploy"      |
| Errors   | HTTP status codes explained     | "We use error code `novel_not_owned`"    |
| Database | PostgreSQL replication concepts | "Primary: prod-db-1, Replica: prod-db-2" |

#### Creating Your SKILLS.md

**Step 1: Create the file**

```bash
touch SKILLS.md
git add SKILLS.md
git commit -m "docs: add team skills document"
```

**Step 2: Start with basics**
Copy the template above and fill in:

- Current team members
- Current stack (from AGENTS.md)
- One pattern you already use

**Step 3: Add to it over time**
Don't try to document everything at once. Add as you go.

**Step 4: Review in team meetings**
"Did anyone solve something interesting this week?"
→ Add it to SKILLS.md

#### Benefits

After 3 months of maintaining SKILLS.md:

- ✅ New team members onboard faster (read SKILLS.md → understand your patterns)
- ✅ Fewer repeated questions (answers documented)
- ✅ Consistent code (everyone follows same patterns)
- ✅ Institutional knowledge preserved (doesn't leave with people)
- ✅ Faster problem solving (search SKILLS.md first)

#### Estimated Time

- **Initial creation:** 30 minutes (use template above)
- **Weekly maintenance:** 5-10 minutes
- **Monthly review:** 30 minutes
- **Long-term value:** Saves hours per week as team grows

---

## Summary: The Order of Operations

---

### Core Concepts

#### Why Test?

**Problems testing solves:**

1. **Catch bugs before users do** — automated tests run every time you change code
2. **Document behavior** — tests show how the system should work
3. **Enable refactoring** — change code confidently, tests prove it still works
4. **Prevent regressions** — ensure old features don't break when adding new ones

**The cost of bugs:**

- Found during development: 1x cost (fix immediately)
- Found during QA: 10x cost (context switch, retesting)
- Found in production: 100x cost (angry users, reputation damage)

#### The Testing Pyramid

```
        /\
       /  \     E2E Tests (slow, expensive, high confidence)
      /    \
     /------\   Integration Tests (medium speed/cost)
    /        \
   /----------\ Unit Tests (fast, cheap, low confidence)
  /__________\
```

**Unit Tests:**

- Test individual functions in isolation
- Fast (milliseconds)
- Example: "Does validateEmail() return true for valid emails?"

**Integration Tests:**

- Test how pieces work together
- Medium speed (seconds)
- Example: "Does the API endpoint save to the database?"

**E2E (End-to-End) Tests:**

- Test the whole application like a real user
- Slow (seconds to minutes)
- Example: "Can a user fill the form and create a novel?"

**NovelTracker uses:**

- **Newman (Postman)** — API integration tests
- **Playwright** — E2E UI tests

#### API Testing with Newman/Postman

**Postman** is a tool for testing APIs. You create **collections** of requests.

**Newman** runs Postman collections from the command line (CI/CD).

**A Postman collection structure:**

```json
{
  "name": "NovelTracker API Tests",
  "item": [
    {
      "name": "Create Novel - Success",
      "request": {
        "method": "POST",
        "url": "http://localhost:3000/api/novels",
        "body": {
          "author": "Stanisław Lem",
          "polishTitle": "Solaris",
          ...
        }
      },
      "tests": [
        "pm.test('Status is 201', () => {",
        "  pm.response.to.have.status(201);",
        "});",
        "pm.test('Returns novel with ID', () => {",
        "  const json = pm.response.json();",
        "  pm.expect(json.id).to.exist;",
        "});"
      ]
    }
  ]
}
```

**What you can test:**

- Status codes (200, 201, 400, 404, 500)
- Response body structure
- Response headers
- Response time
- Data validation

#### E2E Testing with Playwright

**Playwright** is a tool that controls a real browser programmatically.

**What it can do:**

- Navigate to pages
- Click buttons
- Fill form fields
- Assert text appears on screen
- Take screenshots
- Test on Chrome, Firefox, Safari

**A Playwright test:**

```javascript
import { test, expect } from "@playwright/test";

test("create a novel", async ({ page }) => {
  // Navigate to the page
  await page.goto("http://localhost:5173");

  // Fill the form
  await page.fill("#author", "Stanisław Lem");
  await page.fill("#polishTitle", "Solaris");
  await page.fill("#originalTitle", "Solaris");
  await page.fill("#yearPublished", "1961");
  await page.check("text=Science Fiction"); // Check the genre checkbox

  // Submit
  await page.click('button[type="submit"]');

  // Assert success message appears
  await expect(page.locator(".alert-success")).toBeVisible();
  await expect(page.locator(".alert-success")).toContainText("Novel created successfully");
});
```

**Playwright selectors:**

- `#id` — element with id
- `.class` — element with class
- `button` — element tag
- `text=Click me` — element containing text
- `[type="submit"]` — element with attribute

#### Test-Driven Development (TDD)

**TDD process (Red-Green-Refactor):**

1. **Red** — Write a failing test first

   ```javascript
   test("create novel without author fails", async () => {
     const response = await fetch("/api/novels", {
       method: "POST",
       body: JSON.stringify({ polishTitle: "Test" }),
     });
     expect(response.status).toBe(400);
   });
   ```

2. **Green** — Write minimal code to make it pass

   ```javascript
   if (!req.body.author) {
     return res.status(400).json({ error: "validation_error" });
   }
   ```

3. **Refactor** — Clean up the code (tests stay green)
   ```javascript
   const validateNovel = (data) => {
     if (!data.author) throw new ValidationError("Author required");
   };
   ```

**Benefits:**

- Forces you to think about requirements first
- Ensures all code is tested
- Leads to better design (testable code is well-designed code)

### Hands-On Task: Run the NovelTracker Tests

Since the spec-tester agent will generate tests, here's how to understand and run them:

#### Step 1: Understand the Test Structure

Look at the test directories:

```bash
tree app/tests/

app/tests/
├── api/                              # API tests (Postman/Newman)
│   ├── novels.postman_collection.json
│   └── README.md
└── e2e/                              # E2E tests (Playwright)
    ├── create-novel.spec.js
    ├── playwright.config.js
    └── README.md
```

#### Step 2: Run API Tests

```bash
# Install Newman globally if not already
npm install -g newman

# Run the API tests
npm run test:api

# Or manually:
newman run app/tests/api/novels.postman_collection.json

# Output shows:
# ✓ Create Novel - Valid Data
# ✓ Create Novel - Missing Author (400)
# ✓ Create Novel - Invalid Year (400)
```

**What to look for:**

- Green checkmarks = passing tests
- Red X = failing tests
- Failure messages explain what went wrong

#### Step 3: Run E2E Tests

```bash
# Make sure backend and frontend are running first!
npm run dev:server   # Terminal 1
npm run dev:client   # Terminal 2

# In a third terminal:
npm run test:e2e

# Or manually:
npx playwright test

# To run with UI (see the browser):
npx playwright test --headed

# To debug a specific test:
npx playwright test --debug
```

**Playwright output:**

```
Running 20 tests using 3 workers

  ✓ create-novel.spec.js:10:1 › create novel with required fields (5s)
  ✓ create-novel.spec.js:25:1 › create novel with optional fields (4s)
  ✗ create-novel.spec.js:40:1 › reject novel without author (3s)

  1 failed
    create-novel.spec.js:40:1 › reject novel without author ======

    Error: Timed out 5000ms waiting for expect(locator).toBeVisible()

    Call log:
      - expect.toBeVisible with timeout 5000ms
      - waiting for selector ".alert-error"
```

#### Step 4: Understand a Failing Test

When a test fails, read the error carefully:

**Example failure:**

```
Error: Timed out 5000ms waiting for expect(locator).toBeVisible()
  - waiting for selector ".alert-error"
```

**This means:**

- Playwright looked for an element with class `alert-error`
- It waited 5 seconds
- The element never appeared
- **Likely cause:** Your form doesn't show an error message when author is missing

**How to fix:**

1. Look at the test to understand what it expects
2. Look at your code to see what actually happens
3. Fix the code or fix the test (if the test is wrong)

#### Step 5: Write a Simple Test Yourself

Create: `app/tests/e2e/my-first-test.spec.js`

```javascript
import { test, expect } from "@playwright/test";

test("homepage loads", async ({ page }) => {
  // Navigate to the homepage
  await page.goto("http://localhost:5173");

  // Check that "NovelTracker" appears
  await expect(page.locator("h1")).toContainText("NovelTracker");
});

test("form has all required fields", async ({ page }) => {
  await page.goto("http://localhost:5173");

  // Check that all fields exist
  await expect(page.locator("#author")).toBeVisible();
  await expect(page.locator("#polishTitle")).toBeVisible();
  await expect(page.locator("#originalTitle")).toBeVisible();
  await expect(page.locator("#yearPublished")).toBeVisible();
  await expect(page.locator('button[type="submit"]')).toBeVisible();
});
```

Run it:

```bash
npx playwright test my-first-test.spec.js
```

### What to Observe

**When tests pass:**

- Green checkmarks
- Fast execution (< 1 minute for all tests)
- Builds confidence that your code works

**When tests fail:**

- Read the error message carefully
- Look at the "Call log" or stack trace
- Use `--headed` flag to see what the browser does
- Use `page.pause()` to stop and inspect the page

**Playwright trace viewer (after a failure):**

```bash
npx playwright show-trace test-results/failed-test/trace.zip
```

This shows a timeline of everything Playwright did.

### Common Test Patterns

**1. Setup/Teardown (database cleanup):**

```javascript
test.beforeEach(async () => {
  // Clear database before each test
  await db.query("DELETE FROM novels");
});
```

**2. Waiting for async operations:**

```javascript
// Wait for element to appear
await page.waitForSelector(".alert-success");

// Wait for navigation
await page.click('a[href="/novels"]');
await page.waitForURL("**/novels");

// Wait for API response
await page.waitForResponse("**/api/novels");
```

**3. Testing error cases:**

```javascript
test("shows error when server is down", async ({ page }) => {
  // Mock the API to return 500
  await page.route("**/api/novels", (route) => {
    route.fulfill({ status: 500, body: '{"error":"server_error"}' });
  });

  await page.goto("http://localhost:5173");
  await page.fill("#author", "Test");
  await page.click('button[type="submit"]');

  // Error message should appear
  await expect(page.locator(".alert-error")).toBeVisible();
});
```

### Self-Check Questions

1. **What are the three levels of the testing pyramid?**
   - Answer: Unit tests (bottom), Integration tests (middle), E2E tests (top)

2. **What is the difference between Postman and Newman?**
   - Answer: Postman is a GUI tool; Newman runs Postman collections from command line

3. **What does Playwright do?**
   - Answer: Controls a real browser programmatically to test the UI like a real user

4. **What is TDD and what are its three steps?**
   - Answer: Test-Driven Development; Red (write failing test), Green (make it pass), Refactor (clean up)

5. **Why do we clear the database before each test?**
   - Answer: To ensure tests are independent and don't affect each other (test isolation)

6. **What does "flaky test" mean?**
   - Answer: A test that sometimes passes and sometimes fails without code changes (usually timing issues)

---

## Phase 5: Version Control with Git

---

### Core Concepts

#### What is Version Control?

**Version control** tracks changes to your code over time, like "Track Changes" in Microsoft Word but much more powerful.

**Problems it solves:**

- **Collaboration** — multiple people work on the same codebase
- **History** — see who changed what and when
- **Undo** — revert mistakes
- **Branching** — experiment without affecting the main code
- **Backup** — your code is safe on a remote server

#### What is Git?

**Git** is a distributed version control system created by Linus Torvalds (Linux creator) in 2005.

**Distributed** means everyone has a full copy of the history, not just the central server.

#### Key Git Concepts

**Repository (repo):**
A folder tracked by git. Contains all files + their history.

**Commit:**
A snapshot of your code at a point in time. Like saving a game.

```
Commit A ← Commit B ← Commit C ← Commit D (current)
```

Each commit has:

- **Hash** — unique ID (e.g., `a3f5e9c`)
- **Author** — who made the change
- **Date** — when it was made
- **Message** — what changed and why
- **Parent** — the previous commit

**Branch:**
A parallel version of your code. The main branch is usually called `main` or `master`.

```
       feature-branch
            ↓
    D ← E ← F
   ↗
A ← B ← C (main)
```

**Working Directory:**
The files you see and edit on your computer.

**Staging Area (Index):**
Files you've marked to include in the next commit.

**HEAD:**
Pointer to your current commit.

#### Basic Git Workflow

```
1. Edit files
2. git add <file>     (stage changes)
3. git commit -m "message"  (save snapshot)
4. git push           (upload to remote server)
```

#### Git Commands Explained

**git init**
Create a new git repository in current folder.

```bash
git init
```

**git clone**
Copy a repository from a remote server to your computer.

```bash
git clone https://bitbucket.org/yourteam/noveltracker.git
```

**git status**
See which files changed, which are staged, which branch you're on.

```bash
git status
```

Output:

```
On branch main
Changes not staged for commit:
  modified:   app/server/src/index.js

Untracked files:
  app/server/src/routes/novels.js
```

**git add**
Stage files for the next commit.

```bash
git add app/server/src/index.js          # Stage one file
git add app/server/src/                  # Stage a directory
git add .                                # Stage all changes (use carefully!)
```

**git commit**
Save a snapshot with a message.

```bash
git commit -m "feat: add novel creation endpoint"
```

**Commit message conventions:**

- `feat:` — new feature
- `fix:` — bug fix
- `docs:` — documentation only
- `refactor:` — code restructure (no behavior change)
- `test:` — add/modify tests
- `chore:` — maintenance (dependencies, config)

**git log**
See commit history.

```bash
git log                           # Full log
git log --oneline                 # Condensed
git log --oneline -10             # Last 10 commits
git log --graph --all --oneline   # Visual branch history
```

Output:

```
a3f5e9c feat: add novel creation endpoint
2b7d4f1 fix: validate year field
8c3a1e5 docs: update README with API docs
```

**git diff**
See what changed.

```bash
git diff                    # Unstaged changes
git diff --staged           # Staged changes
git diff HEAD~1             # Changes since last commit
git diff main feature       # Difference between branches
```

**git branch**
List, create, or delete branches.

```bash
git branch                      # List branches
git branch feature-comments     # Create new branch
git branch -d feature-comments  # Delete branch (safe)
git branch -D feature-comments  # Force delete
```

**git checkout / git switch**
Switch to a different branch.

```bash
git checkout feature-comments   # Old syntax
git switch feature-comments     # New syntax (Git 2.23+)

git checkout -b new-feature     # Create and switch (old)
git switch -c new-feature       # Create and switch (new)
```

**git merge**
Combine two branches.

```bash
git checkout main
git merge feature-comments
```

**Types of merges:**

**Fast-forward** (no divergence):

```
Before:
A ← B ← C (main)
         ↖ D ← E (feature)

After:
A ← B ← C ← D ← E (main)
```

**Three-way merge** (diverged):

```
Before:
    C (main)
   ↗
A ← B
   ↖ D ← E (feature)

After:
    C ← M (main) ← merge commit
   ↗   ↗
A ← B ← D ← E
```

**git pull**
Download changes from remote and merge.

```bash
git pull origin main
# Equivalent to:
# git fetch origin
# git merge origin/main
```

**git push**
Upload your commits to remote server.

```bash
git push origin main              # Push main branch
git push origin feature-comments  # Push feature branch
git push -u origin feature        # Set upstream (first push)
```

**git remote**
Manage remote repositories.

```bash
git remote -v                     # List remotes
git remote add origin <url>       # Add remote
git remote remove origin          # Remove remote
```

#### Merge Conflicts

A **merge conflict** happens when two branches change the same line of code.

**Example conflict:**
You edit line 10: `const port = 3000;`
Your colleague edits line 10: `const port = 8080;`

When you merge, git doesn't know which to keep.

**Conflict markers:**

```javascript
<<<<<<< HEAD (your changes)
const port = 3000;
=======
const port = 8080;
>>>>>>> feature-branch (their changes)
```

**Resolving:**

1. Edit the file, remove markers, choose what to keep:

   ```javascript
   const port = 3000;
   ```

2. Stage the resolved file:

   ```bash
   git add conflicted-file.js
   ```

3. Complete the merge:
   ```bash
   git commit
   ```

#### .gitignore

**`.gitignore`** tells git which files to ignore.

**NovelTracker .gitignore:**

```
# Dependencies
node_modules/

# Environment variables
.env
.env.local

# Build output
dist/
build/

# Logs
*.log
npm-debug.log*

# OS files
.DS_Store
Thumbs.db

# IDE
.vscode/
.idea/
*.swp
```

**Why ignore these?**

- **node_modules/** — huge, can be regenerated with `npm install`
- **.env** — contains secrets
- **dist/** — generated from source code
- **logs** — temporary, change constantly

#### Pull Requests (PRs)

A **pull request** is a request to merge your branch into another branch.

**GitHub/Bitbucket PR workflow:**

1. Create a feature branch
2. Make changes, commit, push
3. Open a PR on GitHub/Bitbucket
4. Team reviews your code, leaves comments
5. You address feedback, push more commits
6. Reviewer approves
7. Merge the PR

**Benefits:**

- Code review before merging
- Discussion thread for the feature
- CI/CD can run tests automatically
- History of why changes were made

### Hands-On Task: Practice Git Workflow

#### Step 1: Check Your Repository

```bash
cd /Users/llebioda/Desktop/Private/NovelTracker

# See current status
git status

# See commit history
git log --oneline -10

# See branches
git branch
```

#### Step 2: Create a Feature Branch

```bash
# Create and switch to a new branch
git switch -c feature/add-novel-favorite-icon

# Verify you're on the new branch
git branch
# * feature/add-novel-favorite-icon
#   main
```

#### Step 3: Make Changes

Add a favorite icon to the novel form:

Edit `app/client/src/components/NovelForm.jsx`:

```jsx
// Find the "Mark as favourite" checkbox and add an icon
<label className="checkbox-label">
  <input type="checkbox" name="isFavourite" checked={formData.isFavourite} onChange={handleChange} />⭐ Mark as favourite
</label>
```

#### Step 4: Stage and Commit

```bash
# See what changed
git status
# Output: modified:   app/client/src/components/NovelForm.jsx

# See the actual diff
git diff app/client/src/components/NovelForm.jsx

# Stage the change
git add app/client/src/components/NovelForm.jsx

# Check staging area
git status
# Output: Changes to be committed: ...

# Commit with a good message
git commit -m "feat: add star icon to favorite checkbox"

# See your commit
git log --oneline -1
```

#### Step 5: Make Another Commit

Add an icon to the submit button:

Edit the same file:

```jsx
<button type="submit" disabled={loading}>
  {loading ? "⏳ Creating..." : "➕ Add Novel"}
</button>
```

```bash
git add app/client/src/components/NovelForm.jsx
git commit -m "feat: add icon to submit button"
```

#### Step 6: View Your Branch History

```bash
# See commits on this branch
git log --oneline main..feature/add-novel-favorite-icon
# Shows the two commits you just made

# Visual graph
git log --graph --oneline --all
```

#### Step 7: Merge Back to Main

```bash
# Switch to main
git switch main

# Merge your feature branch
git merge feature/add-novel-favorite-icon

# Should be a fast-forward merge (no conflicts)
# Output: Fast-forward
#          2 files changed, 10 insertions(+), 5 deletions(-)

# Delete the feature branch (cleanup)
git branch -d feature/add-novel-favorite-icon
```

#### Step 8: Practice Resolving a Conflict

Create a conflict intentionally:

```bash
# Create two branches that change the same line
git switch -c branch-a
# Edit NovelForm.jsx: change "Add Novel" to "Create Novel"
git add .
git commit -m "change button text to Create Novel"

git switch main
git switch -c branch-b
# Edit NovelForm.jsx: change "Add Novel" to "Submit Novel"
git add .
git commit -m "change button text to Submit Novel"

# Try to merge branch-a into branch-b
git merge branch-a
# CONFLICT (content): Merge conflict in app/client/src/components/NovelForm.jsx

# Open the file, you'll see:
# <<<<<<< HEAD
#   Submit Novel
# =======
#   Create Novel
# >>>>>>> branch-a

# Edit to resolve:
# Choose "Create Novel" and remove markers

git add app/client/src/components/NovelForm.jsx
git commit -m "resolve conflict: use Create Novel"

# Clean up
git switch main
git branch -D branch-a branch-b
```

#### Step 9: Push to Remote (if connected)

```bash
# Push main branch to Bitbucket/GitHub
git push origin main

# If you haven't set up a remote yet:
git remote add origin https://bitbucket.org/yourteam/noveltracker.git
git push -u origin main
```

### What to Observe

**After each commit:**

```bash
git log --oneline -5
# See your commit appear at the top
```

**Branch visualization:**

```bash
git log --graph --all --oneline
# See branches diverge and merge
```

**File history:**

```bash
git log --oneline -- app/client/src/components/NovelForm.jsx
# See all commits that touched this file
```

**Who changed what:**

```bash
git blame app/client/src/components/NovelForm.jsx
# See who last edited each line
```

**Undoing changes:**

```bash
# Undo unstaged changes
git checkout -- app/client/src/components/NovelForm.jsx

# Undo last commit (keep changes)
git reset --soft HEAD~1

# Undo last commit (discard changes) DANGEROUS!
git reset --hard HEAD~1
```

### Common Git Workflows

**Feature Branch Workflow:**

```bash
1. git switch -c feature/new-thing
2. # Make changes
3. git add .
4. git commit -m "implement new thing"
5. git push origin feature/new-thing
6. # Open PR on GitHub/Bitbucket
7. # After approval:
8. git switch main
9. git pull origin main
10. git merge feature/new-thing
11. git push origin main
```

**Gitflow Workflow:**

```
main          — production code (always deployable)
develop       — integration branch
feature/*     — new features
bugfix/*      — bug fixes
release/*     — preparing releases
hotfix/*      — urgent production fixes
```

### Self-Check Questions

1. **What is the difference between git add and git commit?**
   - Answer: git add stages changes; git commit saves a snapshot

2. **What is a branch and why would you create one?**
   - Answer: A parallel version of code; to develop features without affecting main

3. **What is a merge conflict?**
   - Answer: When two branches change the same line; git doesn't know which to keep

4. **Why do we use .gitignore?**
   - Answer: To exclude files that shouldn't be tracked (node_modules, .env, build artifacts)

5. **What is the difference between git pull and git fetch?**
   - Answer: fetch downloads changes; pull downloads and merges them

6. **What does git push do?**
   - Answer: Uploads your local commits to the remote server

---

## Phase 6: Containerization with Docker

---

# 🎉 Checkpoint: Month 1 Complete!

You've completed:

- ✅ Phase 0: Web fundamentals
- ✅ Phase 1: Local development
- ✅ Phase 2: Backend (Express + SQL)
- ✅ Phase 3: Frontend (React)
- ✅ Phase 4: Testing
- ✅ Phase 5: Git version control
- ✅ Working create-novel feature (built by agents!)

**Next: Month 2 - Infrastructure (YOU do this)**

---

# PART 2: INFRASTRUCTURE & DEPLOYMENT

> Now you'll learn DevOps. These phases YOU do yourself (not agents).

### Core Concepts

#### The "It Works on My Machine" Problem

**Common scenario:**

- Developer: "My code works fine on my laptop!"
- QA: "It crashes on the test server!"
- Ops: "It won't even start in production!"

**Why?**

- Different Node.js versions
- Missing dependencies
- Different OS (macOS vs Linux)
- Different environment variables

**Docker solves this:** Package your app + all dependencies into a **container** that runs the same everywhere.

#### What is Docker?

**Docker** is a platform for running applications in **containers**.

**Container vs Virtual Machine:**

**Virtual Machine:**

```
┌─────────────────────────┐
│  App A    │    App B    │
│  NodeJS   │   Python    │
├───────────┴─────────────┤
│    Guest OS (Linux)     │ ← Full OS
├─────────────────────────┤
│      Hypervisor         │
├─────────────────────────┤
│    Host OS (macOS)      │
└─────────────────────────┘
```

**Container:**

```
┌─────────────────────────┐
│  App A    │    App B    │
│  NodeJS   │   Python    │
├───────────┴─────────────┤
│    Docker Engine        │
├─────────────────────────┤
│    Host OS (macOS)      │
└─────────────────────────┘
```

**Key differences:**

- Containers share the host OS kernel → lighter, faster
- VMs include full guest OS → heavier, slower
- Container starts in seconds; VM starts in minutes

#### Docker Key Concepts

**Image:**
A blueprint for creating containers. Like a class in programming.

Built from a **Dockerfile** (recipe).

**Container:**
A running instance of an image. Like an object from a class.

**Dockerfile:**
Instructions for building an image.

**Example Dockerfile:**

```dockerfile
# Start from an existing image (base image)
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application code
COPY . .

# Expose port
EXPOSE 3000

# Command to run when container starts
CMD ["node", "src/index.js"]
```

**Docker commands:**

**Build an image:**

```bash
docker build -t noveltracker-server .
# -t = tag (name) for the image
# . = build context (current directory)
```

**List images:**

```bash
docker images
```

**Run a container:**

```bash
docker run -p 3000:3000 noveltracker-server
# -p = port mapping (host:container)
```

**List running containers:**

```bash
docker ps
```

**List all containers (including stopped):**

```bash
docker ps -a
```

**Stop a container:**

```bash
docker stop <container-id>
```

**Remove a container:**

```bash
docker rm <container-id>
```

**Remove an image:**

```bash
docker rmi <image-name>
```

**View logs:**

```bash
docker logs <container-id>
docker logs -f <container-id>  # Follow (like tail -f)
```

**Execute command in running container:**

```bash
docker exec -it <container-id> sh
# -it = interactive terminal
# sh = shell (Alpine Linux uses sh instead of bash)
```

#### Multi-Container Applications with Docker Compose

**Docker Compose** runs multiple containers together.

NovelTracker needs three containers:

1. PostgreSQL database
2. Backend server
3. Frontend client

**docker-compose.yml:**

```yaml
version: "3.8"

services:
  # Database
  db:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: noveltracker
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

  # Backend
  server:
    build:
      context: ..
      dockerfile: docker/Dockerfile.server
    environment:
      DATABASE_URL: postgresql://postgres:postgres@db:5432/noveltracker
      PORT: 3000
    ports:
      - "3000:3000"
    depends_on:
      - db

  # Frontend
  client:
    build:
      context: ..
      dockerfile: docker/Dockerfile.client
    ports:
      - "5173:5173"
    depends_on:
      - server

volumes:
  postgres_data:
```

**Docker Compose commands:**

```bash
# Start all services
docker compose up

# Start in background
docker compose up -d

# View logs
docker compose logs -f

# Stop all services
docker compose down

# Stop and remove volumes (data)
docker compose down -v

# Rebuild images
docker compose build

# Rebuild and start
docker compose up --build
```

#### Volumes (Persistent Data)

**Problem:** When a container stops, its data is lost.

**Solution:** **Volumes** store data outside the container.

**Types:**

**Named volume:**

```yaml
volumes:
  - postgres_data:/var/lib/postgresql/data
```

Docker manages it. Data persists when container is removed.

**Bind mount:**

```yaml
volumes:
  - ./app/server:/app
```

Maps a host directory to a container directory. Good for development (live reload).

**Where are volumes stored?**

```bash
docker volume ls
docker volume inspect postgres_data
# Shows: "Mountpoint": "/var/lib/docker/volumes/postgres_data/_data"
```

#### Networking

Containers in the same docker-compose file can talk to each other by **service name**.

```yaml
services:
  db:
    image: postgres
  server:
    environment:
      DATABASE_URL: postgresql://user:pass@db:5432/noveltracker
      #                                    ↑ service name, not "localhost"
```

**Why not localhost?**
Each container is isolated. `localhost` in the server container refers to itself, not the host machine.

**How it works:**
Docker creates a virtual network. Service names act as hostnames.

#### Dockerfile Best Practices

**1. Use specific base image versions:**

```dockerfile
# GOOD
FROM node:18-alpine

# BAD (can break when "latest" changes)
FROM node:latest
```

**2. Use .dockerignore:**
Create `.dockerignore` to exclude files from the build context:

```
node_modules/
.env
.git/
*.log
```

**3. Order layers by change frequency:**

```dockerfile
# Copy package.json first (changes rarely)
COPY package*.json ./
RUN npm ci

# Copy code last (changes often)
COPY . .
```

**Why?** Docker caches layers. If package.json doesn't change, npm ci is skipped (faster builds).

**4. Use multi-stage builds (advanced):**

```dockerfile
# Build stage
FROM node:18 AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Production stage
FROM node:18-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY package*.json ./
RUN npm ci --only=production
CMD ["node", "dist/index.js"]
```

Smaller final image (dev dependencies not included).

### Hands-On Task: Containerize NovelTracker

#### Step 1: Create Dockerfile for Server

Create: `app/docker/Dockerfile.server`

```dockerfile
# Use Node.js 18 on Alpine Linux (small base image)
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Copy package files
COPY app/server/package*.json ./

# Install dependencies (use ci for reproducible builds)
RUN npm ci --only=production

# Copy application code
COPY app/server/ ./

# Expose port 3000
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => { process.exit(r.statusCode === 200 ? 0 : 1) })"

# Run the server
CMD ["node", "src/index.js"]
```

#### Step 2: Create Dockerfile for Client

Create: `app/docker/Dockerfile.client`

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY app/client/package*.json ./

# Install dependencies
RUN npm ci

# Copy application code
COPY app/client/ ./

# Expose Vite port
EXPOSE 5173

# Run Vite dev server
# Note: In production, you'd build and serve static files with nginx
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
```

**Note:** `--host 0.0.0.0` makes Vite accessible from outside the container.

#### Step 3: Create docker-compose.yml

Create: `app/docker/docker-compose.yml`

```yaml
version: "3.8"

services:
  # PostgreSQL database
  db:
    image: postgres:15-alpine
    container_name: noveltracker-db
    environment:
      POSTGRES_DB: noveltracker
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Backend server
  server:
    build:
      context: ../..
      dockerfile: app/docker/Dockerfile.server
    container_name: noveltracker-server
    environment:
      DATABASE_URL: postgresql://postgres:postgres@db:5432/noveltracker
      PORT: 3000
      NODE_ENV: development
    ports:
      - "3000:3000"
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped

  # Frontend client
  client:
    build:
      context: ../..
      dockerfile: app/docker/Dockerfile.client
    container_name: noveltracker-client
    environment:
      VITE_API_URL: http://localhost:3000
    ports:
      - "5173:5173"
    depends_on:
      - server
    restart: unless-stopped

volumes:
  postgres_data:
    driver: local
```

#### Step 4: Create .dockerignore

Create: `app/docker/.dockerignore` (at repository root)

```
node_modules/
npm-debug.log
.env
.git/
.gitignore
README.md
*.md
.DS_Store
dist/
build/
coverage/
.vscode/
.idea/
```

#### Step 5: Build and Run

```bash
cd /Users/llebioda/Desktop/Private/NovelTracker

# Build images (first time is slow)
docker compose -f app/docker/docker-compose.yml build

# Start all services
docker compose -f app/docker/docker-compose.yml up

# You should see output from all three services
# Wait until you see "Server listening on port 3000"

# In another terminal, check running containers
docker ps

# Should show:
# noveltracker-db
# noveltracker-server
# noveltracker-client
```

#### Step 6: Test the Containerized App

```bash
# Test backend health
curl http://localhost:3000/health
# Should return: {"status":"ok"}

# Open browser to http://localhost:5173
# Should see the NovelTracker app

# Create a novel to test end-to-end
```

#### Step 7: Run Database Migrations

```bash
# Access the server container
docker exec -it noveltracker-server sh

# Inside the container:
npm run migrate

# Exit
exit
```

Or run a one-off command:

```bash
docker compose -f app/docker/docker-compose.yml exec server npm run migrate
```

#### Step 8: View Logs

```bash
# All services
docker compose -f app/docker/docker-compose.yml logs -f

# Just server
docker compose -f app/docker/docker-compose.yml logs -f server

# Last 100 lines
docker compose -f app/docker/docker-compose.yml logs --tail=100 server
```

#### Step 9: Stop and Clean Up

```bash
# Stop all services (keeps data)
docker compose -f app/docker/docker-compose.yml down

# Stop and remove data
docker compose -f app/docker/docker-compose.yml down -v

# Remove all images
docker compose -f app/docker/docker-compose.yml down --rmi all
```

### What to Observe

**During build:**

- Watch Docker download base images
- Note the layered output (Step 1/8, Step 2/8, etc.)
- Rebuilding is faster (cached layers)

**During run:**

- Database starts first (db service)
- Server waits for database to be healthy
- Client starts after server
- All logs mixed together (use `-f server` to filter)

**Container isolation:**

```bash
# Server container can't access host files
docker exec -it noveltracker-server ls /Users
# Permission denied or empty

# But it can access its own files
docker exec -it noveltracker-server ls /app
# Shows: src/ package.json etc.
```

**Networking:**

```bash
# From server container, database is accessible at "db:5432"
docker exec -it noveltracker-server ping db
# PING db (172.18.0.2): 56 data bytes
```

**Volume persistence:**

```bash
# Create a novel
# Stop containers
docker compose -f app/docker/docker-compose.yml down

# Start again
docker compose -f app/docker/docker-compose.yml up

# Novel still exists (data persisted in postgres_data volume)
```

### Common Docker Issues

**1. Port already in use:**

```
Error: bind: address already in use
```

Solution: Stop the process using the port or change the port in docker-compose.yml

**2. Out of disk space:**

```
Error: no space left on device
```

Solution: Clean up old images/containers

```bash
docker system prune -a
docker volume prune
```

**3. Container exits immediately:**

```bash
docker compose logs server
# Check error message
```

Common causes: missing environment variable, database not ready

**4. Can't connect to database:**
Solution: Use service name (`db`), not `localhost`

### Self-Check Questions

1. **What is the difference between an image and a container?**
   - Answer: Image is a blueprint; container is a running instance

2. **What is the purpose of a Dockerfile?**
   - Answer: Instructions for building a Docker image

3. **Why do we use docker-compose for NovelTracker?**
   - Answer: To run multiple containers (db, server, client) together as one application

4. **What is a volume and why do we need one for PostgreSQL?**
   - Answer: Volumes persist data outside containers; PostgreSQL data survives container restarts

5. **Why do we use `db:5432` instead of `localhost:5432` in DATABASE_URL?**
   - Answer: Containers are isolated; `db` is the service name that Docker resolves to the database container

6. **What does `depends_on` do in docker-compose.yml?**
   - Answer: Defines startup order; ensures dependencies start first

---

## Phase 7: Continuous Integration & Deployment with Jenkins

---

### Core Concepts

#### What is CI/CD?

**CI/CD** stands for Continuous Integration and Continuous Deployment/Delivery.

**The Old Way (Manual):**

1. Developer writes code on their laptop
2. Developer manually tests
3. Developer tells QA "it's ready"
4. QA manually tests on test server
5. QA tells Ops "it's ready"
6. Ops manually deploys to production
7. **Problem:** This takes days or weeks; mistakes happen in manual steps

**The New Way (CI/CD):**

1. Developer pushes code to git
2. **Automated tests run immediately** (CI)
3. If tests pass, **automatically deploy** to test server (CD)
4. After approval, **automatically deploy** to production (CD)
5. **Benefit:** Deployment happens in minutes; automation prevents mistakes

#### Continuous Integration (CI)

**Definition:** Automatically build and test code every time someone pushes to git.

**What happens in CI:**

1. Developer pushes code to Bitbucket
2. Jenkins detects the push (webhook or polling)
3. Jenkins downloads the code
4. Jenkins runs `npm install`
5. Jenkins runs `npm test`
6. If tests pass: ✅ Build succeeds
7. If tests fail: ❌ Build fails, developer is notified

**Benefits:**

- Catch bugs early (before they reach production)
- Everyone knows if the main branch is healthy
- Forces discipline (must write tests)

#### Continuous Deployment (CD)

**Definition:** Automatically deploy passing builds to servers.

**Two flavors:**

**Continuous Delivery:**

- Tests pass → build artifact (Docker image)
- **Human approves** → deploy to production

**Continuous Deployment:**

- Tests pass → automatically deploy to production
- **No human approval** (fully automated)

NovelTracker will use **Continuous Delivery** (manual approval before production).

#### What is Jenkins?

**Jenkins** is an open-source automation server. It's the most popular CI/CD tool.

**Alternatives:**

- GitHub Actions (built into GitHub)
- GitLab CI (built into GitLab)
- CircleCI (cloud service)
- Travis CI (cloud service)

**Why Jenkins?**

- Free and open-source
- Runs on your own servers (not cloud-only)
- Thousands of plugins
- Used by most enterprises

#### Jenkins Key Concepts

**Job:**
A configured task. Example: "Build NovelTracker backend"

**Pipeline:**
A series of stages that run in order.

**Example pipeline:**

```
Checkout → Install → Test → Build → Deploy
```

**Jenkinsfile:**
A file that defines the pipeline in code (instead of clicking in the UI).

**Example Jenkinsfile:**

```groovy
pipeline {
  agent any

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Install') {
      steps {
        sh 'npm install'
      }
    }

    stage('Test') {
      steps {
        sh 'npm test'
      }
    }

    stage('Build') {
      steps {
        sh 'docker build -t noveltracker:${BUILD_NUMBER} .'
      }
    }
  }
}
```

**Agent:**
Where the job runs. `agent any` = any available Jenkins worker.

**Stage:**
A logical grouping of steps (shown visually in Jenkins UI).

**Step:**
A single action (run command, copy file, etc.).

**Build Triggers:**

**1. Poll SCM (Simple but inefficient):**
Jenkins checks git every N minutes: "Is there a new commit?"

**2. Webhook (Better):**
Bitbucket/GitHub calls Jenkins immediately when code is pushed.

**3. Manual:**
You click "Build Now" in Jenkins UI.

#### Build Artifacts

**Artifact:** Output of a build that gets deployed.

For NovelTracker:

- **Docker image** tagged with build number
- Push to Docker registry (like DockerHub or AWS ECR)

**Why tag with build number?**

```
noveltracker:latest     ← Always overwritten (bad for rollback)
noveltracker:123        ← Specific version (good for rollback)
noveltracker:124
noveltracker:125
```

If build 125 breaks production, you can quickly deploy build 124.

#### Blue-Green Deployment

**Problem:** Deploying to production causes downtime while the app restarts.

**Solution: Blue-Green Deployment**

**Setup:**

- Two identical environments: **Blue** (current production) and **Green** (new version)
- Load balancer routes traffic to Blue

**Deployment:**

1. Deploy new version to Green (users still on Blue)
2. Test Green
3. Switch load balancer to Green
4. Blue becomes the standby (for rollback)

**Zero downtime!**

### Hands-On Task: Set Up Jenkins for NovelTracker

#### Step 1: Install Jenkins Locally

```bash
# Install Jenkins (macOS)
brew install jenkins-lts

# Start Jenkins as a service
brew services start jenkins-lts

# Check it's running
brew services list
# Should show: jenkins-lts  started

# Jenkins runs on port 8080
# Open browser: http://localhost:8080
```

**First-time setup:**

1. Jenkins shows an unlock screen
2. Get the initial password:
   ```bash
   cat ~/.jenkins/secrets/initialAdminPassword
   ```
3. Copy-paste the password into Jenkins
4. Click "Install suggested plugins" (this takes a few minutes)
5. Create an admin user (username, password, email)

#### Step 2: Create a Jenkinsfile

Create: `app/jenkins/Jenkinsfile`

```groovy
pipeline {
  agent any

  environment {
    // Environment variables available to all stages
    DOCKER_REGISTRY = 'your-dockerhub-username'
    APP_NAME = 'noveltracker'
    BUILD_TAG = "${env.BUILD_NUMBER}"
  }

  stages {
    stage('Checkout') {
      steps {
        echo 'Checking out code from git...'
        checkout scm
      }
    }

    stage('Install Dependencies') {
      steps {
        echo 'Installing npm dependencies...'
        sh 'npm install'
      }
    }

    stage('Run Tests') {
      parallel {
        stage('API Tests') {
          steps {
            echo 'Running API tests...'
            sh 'npm run test:api'
          }
        }
        stage('E2E Tests') {
          steps {
            echo 'Running E2E tests...'
            sh 'npm run test:e2e'
          }
        }
      }
    }

    stage('Build Docker Images') {
      steps {
        echo 'Building Docker images...'
        script {
          sh """
            docker build -t ${DOCKER_REGISTRY}/${APP_NAME}-server:${BUILD_TAG} -f app/docker/Dockerfile.server .
            docker build -t ${DOCKER_REGISTRY}/${APP_NAME}-client:${BUILD_TAG} -f app/docker/Dockerfile.client .
          """
        }
      }
    }

    stage('Push Images') {
      steps {
        echo 'Pushing images to registry...'
        script {
          // Login to Docker registry (credentials configured in Jenkins)
          withCredentials([usernamePassword(credentialsId: 'dockerhub', usernameVariable: 'DOCKER_USER', passwordVariable: 'DOCKER_PASS')]) {
            sh 'echo $DOCKER_PASS | docker login -u $DOCKER_USER --password-stdin'
          }

          sh """
            docker push ${DOCKER_REGISTRY}/${APP_NAME}-server:${BUILD_TAG}
            docker push ${DOCKER_REGISTRY}/${APP_NAME}-client:${BUILD_TAG}
          """
        }
      }
    }

    stage('Deploy to Test') {
      steps {
        echo 'Deploying to test environment...'
        // This would SSH to test server and restart containers
        sh """
          echo "Would deploy ${BUILD_TAG} to test server"
          # ssh test-server "docker pull ${DOCKER_REGISTRY}/${APP_NAME}-server:${BUILD_TAG}"
          # ssh test-server "docker-compose up -d"
        """
      }
    }

    stage('Approval') {
      steps {
        echo 'Waiting for manual approval...'
        input message: 'Deploy to production?', ok: 'Deploy'
      }
    }

    stage('Deploy to Production') {
      steps {
        echo 'Deploying to production...'
        sh """
          echo "Would deploy ${BUILD_TAG} to production"
          # Similar to test deployment
        """
      }
    }
  }

  post {
    success {
      echo 'Pipeline succeeded! ✅'
      // Send Slack/email notification
    }
    failure {
      echo 'Pipeline failed! ❌'
      // Send Slack/email notification
    }
    always {
      echo 'Cleaning up...'
      // Clean workspace
      cleanWs()
    }
  }
}
```

#### Step 3: Create a Jenkins Pipeline Job

1. Open Jenkins: http://localhost:8080
2. Click **"New Item"**
3. Enter name: **"NovelTracker"**
4. Select **"Pipeline"**
5. Click **OK**

**Configure the pipeline:**

**General section:**

- Description: "NovelTracker CI/CD pipeline"

**Build Triggers:**

- ☑ Poll SCM
- Schedule: `H/5 * * * *` (every 5 minutes)

  **Or set up a webhook** (better):
  - In Bitbucket: Settings → Webhooks → Add webhook
  - URL: `http://your-jenkins-url:8080/bitbucket-hook/`

**Pipeline section:**

- Definition: **Pipeline script from SCM**
- SCM: **Git**
- Repository URL: `https://bitbucket.org/yourteam/noveltracker.git`
- Credentials: (add your Bitbucket credentials)
- Branch: `*/main`
- Script Path: `app/jenkins/Jenkinsfile`

Click **Save**.

#### Step 4: Run Your First Build

1. Click **"Build Now"**
2. Watch the pipeline visualization:
   ```
   [Checkout] → [Install] → [Tests] → [Build] → [Push] → [Deploy Test] → [Approval] → [Deploy Prod]
   ```
3. Click on a stage to see logs

**If a stage fails:**

- Click on the red stage
- Read the log output
- Fix the issue in your code
- Push to git (triggers new build)

#### Step 5: Configure Docker Registry Credentials

For the "Push Images" stage to work:

1. Jenkins → Manage Jenkins → Manage Credentials
2. Click "(global)"
3. Click "Add Credentials"
4. Kind: **Username with password**
5. ID: `dockerhub`
6. Username: (your DockerHub username)
7. Password: (your DockerHub token)
8. Click **Create**

#### Step 6: Test the Full Pipeline

```bash
# Make a small change to the code
echo "// CI/CD test" >> app/server/src/index.js

# Commit and push
git add .
git commit -m "test: trigger Jenkins pipeline"
git push origin main

# Jenkins will detect the push and start a build
# Watch in Jenkins UI: http://localhost:8080/job/NovelTracker/
```

### What to Observe

**Jenkins Dashboard:**

- **Blue ocean** view (install plugin for better UI)
- **Build history** — list of all builds
- **Build #123** — click to see details

**Pipeline visualization:**

- Stages shown as boxes
- Green = passed, Red = failed, Gray = not run yet
- Time duration for each stage

**Console Output:**

- Full log of everything that happened
- Useful for debugging failures

**Build artifacts:**

- Files saved from the build
- Docker images pushed to registry

**Trends:**

- Build success rate over time
- Test results trend
- Build duration trend

### Jenkins Best Practices

**1. Keep Jenkinsfile in git:**

```
✅ Pipeline configuration in code (Jenkinsfile in repo)
❌ Pipeline configuration in Jenkins UI only
```

**2. Fail fast:**

```groovy
stage('Lint') {
  steps {
    sh 'npm run lint'  // Fail here if code style is wrong
  }
}
// Don't waste time building if lint fails
```

**3. Parallel stages:**

```groovy
parallel {
  stage('API Tests') { ... }
  stage('E2E Tests') { ... }
  stage('Lint') { ... }
}
// All three run simultaneously (faster)
```

**4. Cache dependencies:**

```groovy
// Use Docker volume to cache node_modules
sh 'docker run -v npm-cache:/root/.npm ...'
```

**5. Notifications:**

```groovy
post {
  failure {
    slackSend color: 'danger', message: "Build ${BUILD_NUMBER} failed!"
  }
}
```

### Common Jenkins Issues

**1. "Cannot connect to Docker daemon"**

```
Solution: Add Jenkins user to docker group
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
```

**2. "npm: command not found"**

```
Solution: Install Node.js on Jenkins agent
Or use Docker agent that has Node.js
```

**3. "Tests fail in Jenkins but pass locally"**

```
Common causes:
- Different environment variables
- Database not available
- Timing issues (tests run slower on Jenkins)

Solution:
- Print environment variables in Jenkinsfile
- Start database as a Docker service
- Increase test timeouts
```

**4. "Build takes too long"**

```
Solutions:
- Use parallel stages
- Cache dependencies
- Use incremental builds (only rebuild changed parts)
```

### Self-Check Questions

1. **What is the difference between CI and CD?**
   - Answer: CI = automatically test on every push; CD = automatically deploy passing builds

2. **What is a Jenkinsfile?**
   - Answer: A file that defines the pipeline in code (stages, steps, etc.)

3. **What is a stage in Jenkins?**
   - Answer: A logical grouping of steps, shown visually in the pipeline UI

4. **Why do we tag Docker images with build numbers?**
   - Answer: To have specific versions we can rollback to if something breaks

5. **What is the difference between "Poll SCM" and "Webhook"?**
   - Answer: Poll = Jenkins checks git every N minutes; Webhook = git notifies Jenkins immediately

6. **What happens in the "Approval" stage?**
   - Answer: Pipeline pauses and waits for a human to click "Deploy" before continuing

---

## Phase 8: Cloud Hosting on AWS

---

### Core Concepts

#### What is Cloud Computing?

**Traditional (Pre-Cloud):**

- Buy physical servers (expensive!)
- Install in a data center
- Pay for electricity, cooling, security
- Servers sit idle most of the time (wasteful)

**Cloud (Modern):**

- Rent virtual servers by the hour
- Someone else owns the data center
- Scale up/down based on demand
- Pay only for what you use

**Cloud Providers:**

- **AWS** — Amazon Web Services (biggest, 32% market share)
- **Azure** — Microsoft (21%)
- **GCP** — Google Cloud Platform (10%)
- **Others** — DigitalOcean, Linode, Hetzner

#### AWS Key Services for NovelTracker

**EC2 (Elastic Compute Cloud):**

- Virtual servers (like a computer you rent)
- Choose size: small (1 CPU, 1GB RAM) to huge (96 CPUs, 384GB RAM)
- Pay by the hour
- Use case: Run your backend server

**RDS (Relational Database Service):**

- Managed PostgreSQL/MySQL/etc.
- AWS handles backups, updates, scaling
- More expensive than self-hosted, but less work
- Use case: PostgreSQL database for NovelTracker

**S3 (Simple Storage Service):**

- File storage (like Dropbox but for applications)
- Unlimited capacity
- Very cheap ($0.023 per GB per month)
- Use case: Store uploaded book cover images

**ELB (Elastic Load Balancer):**

- Distributes traffic across multiple servers
- Use case: Balance load across 3 backend servers

**VPC (Virtual Private Cloud):**

- Your private network in AWS
- Control which services can talk to each other
- Use case: Database is private (not internet-accessible)

**IAM (Identity and Access Management):**

- Users, roles, permissions
- Example: EC2 server has permission to read S3 but not delete

**CloudWatch:**

- Monitoring and logs
- See CPU usage, disk space, errors
- Set up alerts

#### AWS Regions and Availability Zones

**Region:**
A geographic area (e.g., `us-east-1` = Virginia, `eu-west-1` = Ireland)

**Availability Zone (AZ):**
A data center within a region. Each region has multiple AZs.

```
Region: us-east-1
├── AZ: us-east-1a
├── AZ: us-east-1b
└── AZ: us-east-1c
```

**Why multiple AZs?**
If one data center has a power outage, your app keeps running in another AZ.

**Latency matters:**
Choose a region close to your users. Poland → `eu-central-1` (Frankfurt).

#### EC2 Instance Types

**Naming: `t3.medium`**

- **Family** (`t`) — Type of workload
  - `t` = burstable (CPU credits, good for variable load)
  - `c` = compute-optimized (high CPU)
  - `m` = general purpose (balanced)
  - `r` = memory-optimized (high RAM)
- **Generation** (`3`) — Newer = better price/performance
- **Size** (`medium`) — CPU/RAM amount

**Common sizes:**

- `t3.micro` — 2 vCPU, 1GB RAM (~$7.50/month)
- `t3.small` — 2 vCPU, 2GB RAM (~$15/month)
- `t3.medium` — 2 vCPU, 4GB RAM (~$30/month)

**Free Tier:**

- 750 hours/month of `t2.micro` or `t3.micro` (enough for 1 server running 24/7)
- 12 months free for new accounts

#### Security Groups (Firewall)

**Security Group** = firewall rules for EC2 instances.

**Example:**

```
Inbound Rules:
- Port 22 (SSH): Allow from your IP only
- Port 80 (HTTP): Allow from anywhere (0.0.0.0/0)
- Port 443 (HTTPS): Allow from anywhere
- Port 3000: Allow from VPC only (not internet)

Outbound Rules:
- All traffic: Allow to anywhere
```

**Best practice:**

- Never allow SSH (port 22) from anywhere
- Only allow from your IP: `123.45.67.89/32`

#### RDS vs Self-Hosted PostgreSQL

**Self-Hosted (on EC2):**

- ✅ Cheaper
- ✅ Full control
- ❌ You handle backups
- ❌ You handle updates
- ❌ You handle scaling

**RDS:**

- ✅ Automatic backups
- ✅ Automatic updates
- ✅ Easy scaling (click to add read replicas)
- ✅ Multi-AZ for high availability
- ❌ More expensive (2-3x)

For learning: Start with self-hosted. For production: Use RDS.

#### S3 Buckets

**Bucket** = a folder in S3.

**Bucket naming:**

- Must be globally unique across all AWS accounts
- Example: `noveltracker-prod-images`

**Object** = a file in S3.

**Object key** = path to file.

- Example: `covers/stanislaw-lem-solaris.jpg`

**Access control:**

- **Private** (default) — only your app can read
- **Public read** — anyone can read (for image URLs)
- **Signed URLs** — temporary public access

**Uploading from backend:**

```javascript
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const s3 = new S3Client({ region: "eu-central-1" });

async function uploadImage(file) {
  const key = `covers/${Date.now()}-${file.originalname}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: "noveltracker-prod-images",
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    }),
  );

  return `https://noveltracker-prod-images.s3.eu-central-1.amazonaws.com/${key}`;
}
```

### Hands-On Task: Deploy NovelTracker to AWS

#### Step 1: Create an AWS Account

1. Go to aws.amazon.com
2. Click "Create an AWS Account"
3. Enter email, password, account name
4. Enter credit card (required, but you won't be charged if you stay in free tier)
5. Verify phone number
6. Choose "Basic Support" (free)

**Enable MFA (Multi-Factor Authentication):**

1. AWS Console → IAM → Users → (your user)
2. Security credentials → Assign MFA device
3. Use an app like Google Authenticator

**Important:** Set up billing alerts!

1. AWS Console → Billing → Billing Preferences
2. ☑ Receive Free Tier Usage Alerts
3. ☑ Receive Billing Alerts

#### Step 2: Create a Key Pair (SSH Access)

1. AWS Console → EC2 → Key Pairs
2. Click "Create key pair"
3. Name: `noveltracker-key`
4. Type: RSA
5. Format: `.pem` (for macOS/Linux)
6. Click "Create"
7. File downloads: `noveltracker-key.pem`
8. Move it to a safe place:
   ```bash
   mv ~/Downloads/noveltracker-key.pem ~/.ssh/
   chmod 400 ~/.ssh/noveltracker-key.pem
   ```

#### Step 3: Launch an EC2 Instance

1. AWS Console → EC2 → Instances
2. Click "Launch Instance"

**Configure:**

- **Name:** `noveltracker-server`
- **AMI:** Amazon Linux 2023 (free tier eligible)
- **Instance type:** `t3.micro` (free tier)
- **Key pair:** `noveltracker-key`
- **Network:**
  - Create security group
  - Allow SSH (port 22) from "My IP"
  - Allow HTTP (port 80) from "Anywhere"
  - Allow Custom TCP (port 3000) from "Anywhere" (for testing)
- **Storage:** 8GB (free tier)

Click "Launch Instance"

**Wait 2-3 minutes** for the instance to start.

#### Step 4: Connect to Your Instance

```bash
# Get the public IP from AWS Console
# Example: 54.123.45.67

# Connect via SSH
ssh -i ~/.ssh/noveltracker-key.pem ec2-user@54.123.45.67

# You should see:
#   __|  __|_  )
#   _|  (     /   Amazon Linux 2023
#  ___|\___|___|

# You're now inside the EC2 instance!
```

#### Step 5: Install Docker on EC2

```bash
# Update packages
sudo yum update -y

# Install Docker
sudo yum install docker -y

# Start Docker service
sudo systemctl start docker
sudo systemctl enable docker

# Add ec2-user to docker group (no need for sudo)
sudo usermod -aG docker ec2-user

# Log out and back in for group change to take effect
exit
ssh -i ~/.ssh/noveltracker-key.pem ec2-user@54.123.45.67

# Test Docker
docker --version
docker ps
```

#### Step 6: Install Docker Compose

```bash
# Download Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose

# Make executable
sudo chmod +x /usr/local/bin/docker-compose

# Test
docker-compose --version
```

#### Step 7: Deploy NovelTracker

```bash
# Clone your repository
git clone https://bitbucket.org/yourteam/noveltracker.git
cd noveltracker

# Create .env file
nano .env
# Add:
# DATABASE_URL=postgresql://postgres:postgres@db:5432/noveltracker
# PORT=3000
# NODE_ENV=production
# Save: Ctrl+O, Enter, Ctrl+X

# Start the application
docker-compose -f app/docker/docker-compose.yml up -d

# Check containers are running
docker ps

# View logs
docker-compose -f app/docker/docker-compose.yml logs -f
```

#### Step 8: Test the Application

```bash
# From your laptop (not inside EC2):
curl http://54.123.45.67:3000/health
# Should return: {"status":"ok"}

# Open browser:
http://54.123.45.67:5173
# Should see NovelTracker!
```

#### Step 9: Create an RDS Database (Optional, More Professional)

1. AWS Console → RDS → Databases
2. Click "Create database"

**Settings:**

- **Engine:** PostgreSQL 15
- **Templates:** Free tier
- **DB identifier:** `noveltracker-db`
- **Master username:** `postgres`
- **Master password:** (choose a strong password)
- **Instance class:** `db.t3.micro` (free tier)
- **Storage:** 20GB
- **VPC:** Default
- **Public access:** Yes (for testing; No for production)
- **Security group:** Create new → allow PostgreSQL (port 5432) from EC2 security group

Click "Create database" (takes 5-10 minutes)

**Connect from EC2:**

```bash
# Get endpoint from RDS console
# Example: noveltracker-db.abc123.eu-central-1.rds.amazonaws.com

# Update .env on EC2
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@noveltracker-db.abc123.eu-central-1.rds.amazonaws.com:5432/noveltracker

# Restart containers
docker-compose -f app/docker/docker-compose.yml down
docker-compose -f app/docker/docker-compose.yml up -d
```

#### Step 10: Create an S3 Bucket for Images

1. AWS Console → S3
2. Click "Create bucket"
3. Name: `noveltracker-images-your-initials-123` (must be unique)
4. Region: `eu-central-1`
5. **Block Public Access:** Uncheck "Block all public access"
   - ☑ I acknowledge...
6. Click "Create bucket"

**Add bucket policy (allow public read):**

1. Click on your bucket
2. Permissions tab
3. Bucket Policy → Edit
4. Add:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::noveltracker-images-your-initials-123/*"
    }
  ]
}
```

**Configure EC2 to access S3:**

1. AWS Console → IAM → Roles
2. Create role → AWS service → EC2
3. Attach policy: `AmazonS3FullAccess`
4. Name: `noveltracker-ec2-role`
5. Create role
6. EC2 Console → Select instance → Actions → Security → Modify IAM role
7. Choose `noveltracker-ec2-role`
8. Save

Now your EC2 instance can upload to S3 without credentials!

### What to Observe

**AWS Console Dashboard:**

- See all running resources
- Monthly cost estimate (should be $0 on free tier)

**EC2 Metrics (CloudWatch):**

- CPU utilization
- Network in/out
- Disk operations

**Cost Explorer:**

- AWS Console → Cost Explorer
- See what costs money
- Set up budgets ($5 alert)

**S3 Storage:**

- Number of objects (images)
- Storage size
- Request count

### Common AWS Issues

**1. Can't SSH to EC2:**

```
Solution:
- Check security group allows port 22 from your IP
- Your IP changed? Update security group
- Key permissions: chmod 400 noveltracker-key.pem
```

**2. App not accessible on port 3000:**

```
Solution:
- Security group must allow port 3000 from 0.0.0.0/0
- Docker containers running? docker ps
- Check logs: docker-compose logs
```

**3. RDS connection refused:**

```
Solution:
- Security group must allow port 5432 from EC2 security group
- Use endpoint, not "localhost"
- Check master password is correct
```

**4. S3 upload permission denied:**

```
Solution:
- IAM role attached to EC2?
- Role has S3 permissions?
- Bucket policy allows uploads?
```

### Self-Check Questions

1. **What is the difference between EC2 and RDS?**
   - Answer: EC2 is a virtual server; RDS is managed PostgreSQL/MySQL

2. **What is an S3 bucket?**
   - Answer: A container for storing files in AWS

3. **What is a region and why does it matter?**
   - Answer: A geographic location; affects latency to users and pricing

4. **What is a security group?**
   - Answer: Firewall rules that control inbound/outbound traffic to EC2 instances

5. **Why do we use an IAM role for EC2 to access S3?**
   - Answer: So the EC2 instance can access S3 without hardcoding AWS credentials in code

6. **What is the AWS Free Tier?**
   - Answer: Limited free usage for 12 months (750 hours t2.micro, 5GB S3, etc.)

---

## Phase 9: HTTPS and Domain Names

---

### Core Concepts

#### HTTP vs HTTPS

**HTTP (HyperText Transfer Protocol):**

- Data sent in **plain text**
- Anyone on the network can read it (like a postcard)
- Vulnerable to man-in-the-middle attacks

**HTTPS (HTTP Secure):**

- Data is **encrypted** (like a sealed envelope)
- Uses SSL/TLS certificates
- Browsers show a lock icon 🔒
- Required for: passwords, payments, personal data

**What happens without HTTPS:**

```
You → "My password is: secret123" → Server
                ↑
         Hacker can read this!
```

**What happens with HTTPS:**

```
You → "aG6#9kL@3..." (encrypted) → Server
                ↑
         Hacker sees gibberish
```

#### SSL/TLS Certificates

**SSL** = Secure Sockets Layer (old name)  
**TLS** = Transport Layer Security (new name, but everyone still says "SSL")

**What is a certificate?**
A digital file that proves:

1. This website is who it claims to be
2. Encryption keys for secure communication

**Certificate contains:**

- Domain name (noveltracker.com)
- Organization name
- Public key
- Expiration date
- Signature from Certificate Authority (CA)

**Certificate Authority (CA):**
A trusted organization that verifies identities and issues certificates.

**Examples:**

- Let's Encrypt (free, automated)
- DigiCert (paid)
- Cloudflare (free with their CDN)

**How browsers trust certificates:**

1. Browser has a list of trusted CAs (built-in)
2. Website shows certificate signed by trusted CA
3. Browser verifies signature
4. ✅ Trusted → show lock icon
5. ❌ Not trusted → show warning

#### Domain Names and DNS

**IP Address:**
Computers identify each other with numbers: `54.123.45.67`

**Domain Name:**
Humans use names: `noveltracker.com`

**DNS (Domain Name System):**
Translates domain names to IP addresses (like a phone book).

**Example:**

```
You type: noveltracker.com
         ↓
DNS lookup: "What's the IP for noveltracker.com?"
         ↓
DNS responds: "54.123.45.67"
         ↓
Your browser connects to: 54.123.45.67
```

**DNS Record Types:**

**A Record:**
Maps domain to IPv4 address.

```
noveltracker.com → 54.123.45.67
```

**CNAME Record:**
Maps domain to another domain (alias).

```
www.noveltracker.com → noveltracker.com
```

**MX Record:**
Maps domain to mail server.

```
noveltracker.com → mail.google.com (for Gmail)
```

**TXT Record:**
Arbitrary text (used for verification, SPF, etc.)

**DNS Propagation:**
When you change DNS records, it takes time to spread worldwide (15 minutes to 48 hours).

**TTL (Time To Live):**
How long DNS records are cached.

- Low TTL (300 seconds) = changes propagate quickly, but more lookups
- High TTL (86400 seconds = 1 day) = fewer lookups, but changes are slow

#### Let's Encrypt

**Let's Encrypt** is a free, automated Certificate Authority.

**Before Let's Encrypt (2015):**

- SSL certificates cost $50-500/year
- Manual renewal process
- Many sites used HTTP

**After Let's Encrypt:**

- Free forever
- Automated issuance and renewal
- 90% of websites now use HTTPS

**How it works:**

1. You run Certbot on your server
2. Certbot proves you control the domain (HTTP or DNS challenge)
3. Let's Encrypt issues a certificate (valid 90 days)
4. Certbot auto-renews every 60 days

#### Reverse Proxy with Nginx

**Problem:**

- Backend runs on port 3000
- HTTPS runs on port 443
- How do we connect them?

**Solution: Nginx as a Reverse Proxy**

**Nginx** is a high-performance web server that:

- Handles HTTPS (SSL termination)
- Forwards requests to your backend
- Serves static files (frontend)
- Handles thousands of connections efficiently

**Architecture:**

```
User Browser
     ↓ HTTPS (port 443)
   Nginx (reverse proxy)
     ↓ HTTP (port 3000)
  Backend Server
```

**Benefits:**

- Backend doesn't need to handle SSL (simpler)
- Nginx is much faster at serving static files than Node.js
- One Nginx can proxy to multiple backend services

**Example Nginx config:**

```nginx
server {
    listen 80;
    server_name noveltracker.com;

    # Redirect HTTP to HTTPS
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name noveltracker.com;

    # SSL certificates
    ssl_certificate /etc/letsencrypt/live/noveltracker.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/noveltracker.com/privkey.pem;

    # Proxy API requests to backend
    location /api {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Serve frontend static files
    location / {
        root /var/www/noveltracker;
        try_files $uri $uri/ /index.html;
    }
}
```

### Hands-On Task: Add HTTPS to NovelTracker

#### Step 1: Buy a Domain Name

**Registrars (where to buy):**

- Namecheap ($10-15/year for .com)
- GoDaddy
- Google Domains
- Cloudflare Registrar

**Example:** Buy `noveltracker.com` for $12/year

**After purchase:**

- You'll have access to DNS management
- Default nameservers point to the registrar's DNS

#### Step 2: Point Domain to Your EC2 Instance

1. Log in to your domain registrar
2. Find DNS settings
3. Add an **A record:**
   - Host: `@` (means root domain)
   - Value: `54.123.45.67` (your EC2 public IP)
   - TTL: 300 (5 minutes)
4. Add another **A record:**
   - Host: `www`
   - Value: `54.123.45.67`
   - TTL: 300

**Wait 5-15 minutes**, then test:

```bash
# Check DNS resolved
nslookup noveltracker.com
# Should show your EC2 IP

ping noveltracker.com
# Should reach your EC2 instance
```

#### Step 3: Install Nginx on EC2

```bash
# SSH to your EC2 instance
ssh -i ~/.ssh/noveltracker-key.pem ec2-user@54.123.45.67

# Install Nginx
sudo yum install nginx -y

# Start Nginx
sudo systemctl start nginx
sudo systemctl enable nginx

# Check it's running
curl http://localhost
# Should show Nginx welcome page

# From your laptop, visit:
# http://noveltracker.com
# Should show Nginx welcome page
```

#### Step 4: Configure Nginx as Reverse Proxy

```bash
# On EC2, create Nginx config
sudo nano /etc/nginx/conf.d/noveltracker.conf
```

Add this configuration:

```nginx
server {
    listen 80;
    server_name noveltracker.com www.noveltracker.com;

    # Allow Let's Encrypt verification
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    # Proxy API requests to backend
    location /api {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # Proxy frontend to Vite (dev) or serve static files (prod)
    location / {
        proxy_pass http://localhost:5173;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
# Test configuration
sudo nginx -t
# Should say: syntax is ok

# Reload Nginx
sudo systemctl reload nginx

# Test it works
curl http://noveltracker.com/api/health
# Should return: {"status":"ok"}
```

#### Step 5: Install Certbot (Let's Encrypt Client)

```bash
# Install Certbot
sudo yum install certbot python3-certbot-nginx -y

# Run Certbot
sudo certbot --nginx -d noveltracker.com -d www.noveltracker.com

# Follow prompts:
# - Enter email: your@email.com
# - Agree to terms: Y
# - Share email: N (optional)
# - Redirect HTTP to HTTPS: 2 (Yes, recommended)

# Certbot will:
# 1. Verify you own the domain
# 2. Issue certificates
# 3. Modify Nginx config to use them
# 4. Set up auto-renewal
```

**Certbot output:**

```
Congratulations! You have successfully enabled https://noveltracker.com

Certificates are saved at:
/etc/letsencrypt/live/noveltracker.com/fullchain.pem
/etc/letsencrypt/live/noveltracker.com/privkey.pem

Your cert will expire on 2024-02-20.
Certbot has set up a scheduled task to automatically renew this cert.
```

#### Step 6: Test HTTPS

```bash
# From your laptop:
curl https://noveltracker.com/api/health
# Should return: {"status":"ok"}

# Open browser:
# https://noveltracker.com
# Should see 🔒 in address bar
```

**Click the lock icon:**

- Certificate issued by: Let's Encrypt
- Valid until: (90 days from now)
- Secure connection

#### Step 7: Verify Auto-Renewal

```bash
# On EC2, test renewal
sudo certbot renew --dry-run
# Should say: Congratulations, all simulated renewals succeeded

# Check cron job for auto-renewal
sudo systemctl status certbot-renew.timer
# Active: active (waiting)
```

Certbot automatically renews certificates 30 days before expiration.

#### Step 8: Update Security Group

```bash
# AWS Console → EC2 → Security Groups
# Select your instance's security group

# Inbound rules should include:
# - Port 22 (SSH) from your IP
# - Port 80 (HTTP) from 0.0.0.0/0
# - Port 443 (HTTPS) from 0.0.0.0/0

# Remove port 3000 (no longer needed, Nginx proxies it)
```

### What to Observe

**Browser address bar:**

```
Before: http://54.123.45.67:3000
         ↓
After:  https://noveltracker.com 🔒
```

**Certificate details:**

1. Click the lock icon
2. Certificate → Details
3. See: issuer, expiration, public key

**Redirect:**
Visit `http://noveltracker.com` → automatically redirects to `https://noveltracker.com`

**Headers:**

```bash
curl -I https://noveltracker.com
# Look for:
# HTTP/2 200
# strict-transport-security: max-age=31536000
```

**SSL Labs Test:**
Visit ssllabs.com/ssltest/analyze.html?d=noveltracker.com

- Should get an A or A+ rating

### Advanced: Custom Domain for Multiple Services

**Subdomains:**

```
api.noveltracker.com   → Backend API
app.noveltracker.com   → Frontend
admin.noveltracker.com → Admin panel
```

**DNS:**

```
A    @     → 54.123.45.67
A    api   → 54.123.45.67
A    app   → 54.123.45.67
A    admin → 54.123.45.67
```

**Nginx:**

```nginx
# Backend
server {
    listen 443 ssl;
    server_name api.noveltracker.com;
    ssl_certificate /etc/letsencrypt/live/api.noveltracker.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.noveltracker.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
    }
}

# Frontend
server {
    listen 443 ssl;
    server_name app.noveltracker.com;
    ssl_certificate /etc/letsencrypt/live/app.noveltracker.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.noveltracker.com/privkey.pem;

    location / {
        proxy_pass http://localhost:5173;
    }
}
```

### Self-Check Questions

1. **What is the difference between HTTP and HTTPS?**
   - Answer: HTTPS encrypts data; HTTP sends data in plain text

2. **What is an SSL/TLS certificate?**
   - Answer: A digital file that proves a website's identity and enables encryption

3. **What is Let's Encrypt?**
   - Answer: A free, automated Certificate Authority that issues SSL certificates

4. **What is DNS and what does it do?**
   - Answer: Domain Name System; translates domain names (noveltracker.com) to IP addresses

5. **What is a reverse proxy?**
   - Answer: A server (like Nginx) that forwards requests to backend servers

6. **Why do SSL certificates expire?**
   - Answer: Security; forces regular renewal to ensure the owner still controls the domain

---

**Congratulations!** You've completed Phase 9. Your NovelTracker app now:

- Has a custom domain name
- Uses HTTPS encryption
- Shows the lock icon in browsers
- Automatically renews its SSL certificate

---

## Phase 10: User Authentication — Login and Security

---

# 🎉 Checkpoint: Month 2 Complete!

NovelTracker is now:

- ✅ Containerized with Docker
- ✅ Automated with Jenkins CI/CD
- ✅ Deployed to AWS
- ✅ Secured with HTTPS
- ✅ **Live on the internet!**

**Next: Add more features + advanced topics**

---

# PART 3: ADVANCED FEATURES & TOPICS

> Pick and choose based on your needs.

### Core Concepts

#### What is Authentication?

**Authentication** = proving who you are  
**Authorization** = proving what you're allowed to do

**Example:**

- Authentication: "I'm John (here's my password)" → Log in
- Authorization: "John can edit novels, but not delete them" → Permission check

**Why NovelTracker needs auth:**
Right now, anyone can create novels. With authentication:

- Users create accounts
- Each user sees only their own novels
- Novels are private to each user

#### Authentication Strategies

**1. Session-Based (Traditional)**

**How it works:**

1. User logs in with email/password
2. Server creates a session, stores it in memory or database
3. Server sends session ID in a cookie
4. Browser includes cookie in every request
5. Server checks session ID to identify user

**Diagram:**

```
Login → Server creates session → Sends cookie
                                      ↓
Every request includes cookie → Server looks up session → User identified
```

**Pros:**

- Server controls sessions (can invalidate immediately)
- Secure (session ID is random, not user data)

**Cons:**

- Stateful (server must remember sessions)
- Doesn't scale easily across multiple servers
- Cookies don't work well with mobile apps

**2. Token-Based (Modern - JWT)**

**JWT = JSON Web Token**

**How it works:**

1. User logs in with email/password
2. Server creates a JWT containing user info
3. JWT is **signed** (but not encrypted)
4. Browser stores JWT (localStorage or cookie)
5. Browser includes JWT in `Authorization` header
6. Server **verifies signature** to trust the token

**Diagram:**

```
Login → Server signs JWT → Sends token
                              ↓
Every request includes token → Server verifies signature → User identified
```

**JWT structure:**

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIxMjMiLCJlbWFpbCI6InVzZXJAZXhhbXBsZS5jb20ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c

Header          .Payload                                        .Signature
(algorithm)     (user data)                                     (verification)
```

Decode at jwt.io:

```json
{
  "userId": "123",
  "email": "user@example.com",
  "exp": 1735689600
}
```

**Pros:**

- Stateless (server doesn't store anything)
- Works with mobile apps
- Scales easily across servers

**Cons:**

- Can't invalidate immediately (token is valid until expiration)
- Larger than session ID
- Must be careful where to store it (XSS risk)

**3. OAuth (Third-Party)**

**OAuth** = "Login with Google/Facebook/GitHub"

**How it works:**

1. User clicks "Login with Google"
2. Redirected to Google
3. Google asks: "Allow NovelTracker to access your email?"
4. User approves
5. Google sends a token to NovelTracker
6. NovelTracker trusts Google verified the user

**Use cases:**

- Don't want to handle passwords
- Leverage existing accounts
- Need social features

**We won't implement OAuth yet** (adds complexity), but good to know it exists.

#### Password Security

**NEVER store passwords in plain text!**

**Wrong:**

```sql
INSERT INTO users (email, password) VALUES ('user@example.com', 'secret123');
```

**Why wrong:**

- If database is hacked, all passwords are exposed
- Employees can see passwords
- Password reuse across sites = disaster

**Right: Hash passwords**

**Hashing** = one-way encryption. You can't reverse it.

```javascript
const bcrypt = require("bcryptjs");

// Hashing
const hash = await bcrypt.hash("secret123", 10);
// $2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy

// Verifying
const isValid = await bcrypt.compare("secret123", hash);
// true
```

**How bcrypt works:**

1. Adds random **salt** (prevents rainbow table attacks)
2. Runs hash algorithm 2^10 (1024) times (slow = harder to brute force)
3. Stores salt + hash together

**Salt example:**

```
User A: password → $2a$10$abc...xyz
User B: password → $2a$10$def...123  (different hash!)
```

Same password, different hashes → attacker can't tell if two users have the same password.

#### Common Security Vulnerabilities

**1. SQL Injection (covered in Phase 2)**

```javascript
// NEVER do this:
db.query(`SELECT * FROM users WHERE email = '${email}'`);

// ALWAYS use parameterized queries:
db.query("SELECT * FROM users WHERE email = $1", [email]);
```

**2. XSS (Cross-Site Scripting)**
Attacker injects JavaScript into your site.

**Example:**

```javascript
// User enters: <script>alert('hacked')</script>
// If you render it directly:
<div>{userInput}</div>  // BAD! Script executes

// React escapes by default (safe):
<div>{userInput}</div>  // React converts < to &lt;
```

**3. CSRF (Cross-Site Request Forgery)**
Attacker tricks user into unwanted actions.

**Example:**

```html
<!-- Evil site includes: -->
<img src="https://noveltracker.com/api/novels/123/delete" />
<!-- If user is logged in, novel gets deleted! -->
```

**Prevention:**

- Use CSRF tokens
- Check `Origin` and `Referer` headers
- Use `SameSite` cookie attribute

**4. Session Hijacking**
Attacker steals session cookie.

**Prevention:**

- Use HTTPS (encrypt cookies in transit)
- Set `httpOnly` flag (JavaScript can't read cookie)
- Set `secure` flag (cookie only sent over HTTPS)

#### Keycloak (Optional Advanced)

**Keycloak** = open-source identity management system.

**What it does:**

- Handles login/logout
- Stores users and passwords
- Supports OAuth, SAML, OpenID Connect
- Provides admin UI
- Handles 2FA, password reset, etc.

**When to use Keycloak:**

- Enterprise applications
- Need advanced features (SSO, LDAP integration)
- Don't want to build auth yourself

**When NOT to use Keycloak:**

- Small projects (overkill)
- Learning (hides complexity)
- Simple requirements

**For NovelTracker:** Start with simple JWT, consider Keycloak later.

### Hands-On Task: Add Authentication to NovelTracker

#### Step 1: Install Dependencies

```bash
npm install --workspace app/server bcryptjs jsonwebtoken cookie-parser
```

**What each does:**

- `bcryptjs` — hash passwords
- `jsonwebtoken` — create and verify JWTs
- `cookie-parser` — parse cookies from requests

#### Step 2: Create Users Table

Create migration: `app/server/migrations/002_create_users.sql`

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Add user_id to novels table
ALTER TABLE novels ADD COLUMN user_id UUID REFERENCES users(id) ON DELETE CASCADE;

-- Index for faster lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_novels_user_id ON novels(user_id);
```

Run it:

```bash
npm run migrate
```

#### Step 3: Create Auth Routes

Create: `app/server/src/routes/auth.js`

```javascript
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "../db.js";

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";
const JWT_EXPIRES_IN = "7d"; // Token valid for 7 days

// POST /api/auth/register
router.post("/register", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({
        error: "validation_error",
        message: "Email and password are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        error: "validation_error",
        message: "Password must be at least 8 characters",
      });
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        error: "validation_error",
        message: "Invalid email format",
      });
    }

    // Check if user already exists
    const existingUser = await db.query("SELECT id FROM users WHERE email = $1", [email.toLowerCase()]);

    if (existingUser.rows.length > 0) {
      return res.status(400).json({
        error: "user_exists",
        message: "Email already registered",
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user
    const result = await db.query("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at", [
      email.toLowerCase(),
      passwordHash,
    ]);

    const user = result.rows[0];

    // Create JWT token
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    // Return user and token
    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at,
      },
      token,
    });
  } catch (err) {
    console.error("Registration error:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to register user",
    });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({
        error: "validation_error",
        message: "Email and password are required",
      });
    }

    // Find user
    const result = await db.query("SELECT id, email, password_hash, created_at FROM users WHERE email = $1", [email.toLowerCase()]);

    if (result.rows.length === 0) {
      return res.status(401).json({
        error: "invalid_credentials",
        message: "Invalid email or password",
      });
    }

    const user = result.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);

    if (!isValidPassword) {
      return res.status(401).json({
        error: "invalid_credentials",
        message: "Invalid email or password",
      });
    }

    // Create JWT token
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    // Return user and token
    res.json({
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at,
      },
      token,
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to log in",
    });
  }
});

// GET /api/auth/me - Get current user
router.get("/me", async (req, res) => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "unauthorized",
        message: "No token provided",
      });
    }

    const token = authHeader.substring(7); // Remove 'Bearer '

    // Verify token
    const decoded = jwt.verify(token, JWT_SECRET);

    // Get user from database
    const result = await db.query("SELECT id, email, created_at FROM users WHERE id = $1", [decoded.userId]);

    if (result.rows.length === 0) {
      return res.status(401).json({
        error: "unauthorized",
        message: "User not found",
      });
    }

    res.json({ user: result.rows[0] });
  } catch (err) {
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({
        error: "invalid_token",
        message: "Invalid token",
      });
    }

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        error: "token_expired",
        message: "Token has expired",
      });
    }

    console.error("Auth check error:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to authenticate",
    });
  }
});

export default router;
```

#### Step 4: Create Auth Middleware

Create: `app/server/src/middleware/auth.js`

```javascript
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";

export function requireAuth(req, res, next) {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      });
    }

    const token = authHeader.substring(7); // Remove 'Bearer '

    // Verify token
    const decoded = jwt.verify(token, JWT_SECRET);

    // Add user info to request
    req.userId = decoded.userId;
    req.userEmail = decoded.email;

    next();
  } catch (err) {
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({
        error: "invalid_token",
        message: "Invalid authentication token",
      });
    }

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        error: "token_expired",
        message: "Authentication token has expired",
      });
    }

    return res.status(500).json({
      error: "server_error",
      message: "Authentication failed",
    });
  }
}
```

#### Step 5: Protect Novel Routes

Modify: `app/server/src/routes/novels.js`

```javascript
import express from "express";
import { db } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// All novel routes require authentication
router.use(requireAuth);

// POST /api/novels — Create a novel (now requires auth)
router.post("/novels", async (req, res) => {
  try {
    const { author, polishTitle, originalTitle, yearPublished, genres, description, isFavourite } = req.body;

    // Validation...

    await db.query("BEGIN");

    // Insert novel WITH user_id
    const novelResult = await db.query(
      `INSERT INTO novels (user_id, author, polish_title, original_title, year_published, description, is_favourite)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        req.userId, // ← User from JWT token
        author,
        polishTitle,
        originalTitle,
        yearPublished,
        description || "",
        isFavourite || false,
      ],
    );

    // ... rest of the code
  } catch (err) {
    // ... error handling
  }
});

// GET /api/novels — List user's novels
router.get("/novels", async (req, res) => {
  try {
    // Only get novels for the authenticated user
    const result = await db.query(
      `SELECT n.*, array_agg(ng.genre) as genres
       FROM novels n
       LEFT JOIN novel_genres ng ON n.id = ng.novel_id
       WHERE n.user_id = $1
       GROUP BY n.id
       ORDER BY n.created_at DESC`,
      [req.userId],
    );

    res.json(result.rows);
  } catch (err) {
    console.error("Error fetching novels:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to fetch novels",
    });
  }
});

export default router;
```

#### Step 6: Wire Up Auth Routes

Modify: `app/server/src/index.js`

```javascript
import express from "express";
import cors from "cors";
import authRouter from "./routes/auth.js";
import novelsRouter from "./routes/novels.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Health check (no auth required)
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// Auth routes (register, login)
app.use("/api/auth", authRouter);

// Novel routes (protected)
app.use("/api", novelsRouter);

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
```

#### Step 7: Add JWT_SECRET to .env

```bash
# Add to .env
JWT_SECRET=your-very-long-random-secret-key-change-this-in-production
```

**Generate a secure secret:**

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

#### Step 8: Test with curl

```bash
# 1. Register
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "secret123"
  }'

# Returns:
# {
#   "user": {"id": "...", "email": "test@example.com"},
#   "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
# }

# 2. Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "secret123"
  }'

# 3. Create novel (with token)
TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

curl -X POST http://localhost:3000/api/novels \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "author": "Stanisław Lem",
    "polishTitle": "Solaris",
    "originalTitle": "Solaris",
    "yearPublished": 1961,
    "genres": ["Science Fiction"]
  }'

# 4. Try without token (should fail)
curl -X POST http://localhost:3000/api/novels \
  -H "Content-Type: application/json" \
  -d '{...}'
# Returns: 401 Unauthorized
```

#### Step 9: Add Frontend Auth (React)

Create: `app/client/src/context/AuthContext.jsx`

```javascript
import { createContext, useState, useContext, useEffect } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [loading, setLoading] = useState(true);

  // Check if token is valid on mount
  useEffect(() => {
    if (token) {
      fetch("http://localhost:3000/api/auth/me", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.user) {
            setUser(data.user);
          } else {
            // Token invalid
            localStorage.removeItem("token");
            setToken(null);
          }
        })
        .catch(() => {
          localStorage.removeItem("token");
          setToken(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [token]);

  const register = async (email, password) => {
    const response = await fetch("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Registration failed");
    }

    setUser(data.user);
    setToken(data.token);
    localStorage.setItem("token", data.token);

    return data;
  };

  const login = async (email, password) => {
    const response = await fetch("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Login failed");
    }

    setUser(data.user);
    setToken(data.token);
    localStorage.setItem("token", data.token);

    return data;
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem("token");
  };

  return <AuthContext.Provider value={{ user, token, loading, register, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
```

Create: `app/client/src/components/LoginForm.jsx`

```javascript
import { useState } from "react";
import { useAuth } from "../context/AuthContext";

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [isRegister, setIsRegister] = useState(false);
  const { login, register } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    try {
      if (isRegister) {
        await register(email, password);
      } else {
        await login(email, password);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="login-form">
      <h2>{isRegister ? "Register" : "Login"}</h2>

      {error && <div className="error">{error}</div>}

      <form onSubmit={handleSubmit}>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />

        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />

        <button type="submit">{isRegister ? "Register" : "Login"}</button>
      </form>

      <button onClick={() => setIsRegister(!isRegister)}>
        {isRegister ? "Already have an account? Login" : "Need an account? Register"}
      </button>
    </div>
  );
}

export default LoginForm;
```

Modify: `app/client/src/App.jsx`

```javascript
import { AuthProvider, useAuth } from "./context/AuthContext";
import LoginForm from "./components/LoginForm";
import NovelForm from "./components/NovelForm";

function AppContent() {
  const { user, logout, loading } = useAuth();

  if (loading) {
    return <div>Loading...</div>;
  }

  if (!user) {
    return <LoginForm />;
  }

  return (
    <div>
      <header>
        <h1>NovelTracker</h1>
        <div>
          <span>Welcome, {user.email}</span>
          <button onClick={logout}>Logout</button>
        </div>
      </header>
      <NovelForm />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
```

Modify: `app/client/src/components/NovelForm.jsx` to include token:

```javascript
// In handleSubmit function:
const { token } = useAuth();

const response = await fetch('http://localhost:3000/api/novels', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`  // ← Add this
  },
  body: JSON.stringify({...})
});
```

### What to Observe

**Registration:**

- Create account
- Token is stored in localStorage
- User is automatically logged in

**Login:**

- Login with credentials
- Token retrieved
- Can create novels

**Protected routes:**

- Try accessing `/api/novels` without token → 401 Unauthorized
- With token → Works

**User isolation:**

- Create novels as User A
- Logout, register as User B
- User B doesn't see User A's novels

**Token expiration:**

- Wait 7 days (or change `JWT_EXPIRES_IN` to `'10s'` for testing)
- Token expires
- Must log in again

### Self-Check Questions

1. **What is the difference between authentication and authorization?**
   - Answer: Authentication proves who you are; authorization proves what you're allowed to do

2. **What is password hashing and why is it important?**
   - Answer: One-way encryption of passwords; protects users if database is hacked

3. **What is a JWT token?**
   - Answer: JSON Web Token, a signed token containing user info that proves identity

4. **Where should you store JWT tokens in a browser?**
   - Answer: localStorage or httpOnly cookies (each has tradeoffs)

5. **What is the difference between session-based and token-based auth?**
   - Answer: Session = server stores state; token = server verifies signature (stateless)

6. **Why use bcrypt instead of MD5 or SHA256 for passwords?**
   - Answer: bcrypt is designed to be slow and includes salting; MD5/SHA256 are fast (bad for passwords)

---

## Phase 11: Kubernetes Basics — Container Orchestration

---

### Core Concepts

#### What is Kubernetes (k8s)?

**Kubernetes** = platform for running containers at scale.

**Docker vs Kubernetes:**

- **Docker** — runs containers on one machine
- **Kubernetes** — runs containers on many machines (a cluster)

**Example:**

- Docker: 1 server, 10 containers
- Kubernetes: 100 servers, 10,000 containers

**What Kubernetes does:**

1. **Scheduling** — decides which server runs which container
2. **Scaling** — adds/removes containers based on load
3. **Self-healing** — restarts crashed containers
4. **Load balancing** — distributes traffic
5. **Rolling updates** — deploys new versions without downtime
6. **Service discovery** — containers find each other by name

**When to use Kubernetes:**

- Multiple environments (dev, staging, prod)
- Need high availability (99.9%+ uptime)
- Traffic varies (need auto-scaling)
- Microservices architecture

**When NOT to use Kubernetes:**

- Simple apps (overkill)
- Learning Docker (learn Docker first)
- Small team (high complexity)

For NovelTracker: **Learn Kubernetes, but don't deploy to it yet**. Use it when scaling becomes necessary.

#### Kubernetes Architecture

**Cluster** = collection of machines running Kubernetes

**Components:**

**Control Plane (Master):**

- **API Server** — receives commands (`kubectl apply`)
- **Scheduler** — assigns pods to nodes
- **Controller Manager** — ensures desired state
- **etcd** — database storing cluster state

**Worker Nodes:**

- **Kubelet** — agent running on each node
- **Container Runtime** — Docker/containerd
- **kube-proxy** — network routing

**Diagram:**

```
┌─────────────────────────────────────┐
│         Control Plane (Master)      │
│  API Server  Scheduler  Controller  │
│            etcd (state)             │
└─────────────────────────────────────┘
              ↓ manages
┌──────────────────────────────────────┐
│          Worker Nodes                │
│  ┌─────────┐  ┌─────────┐           │
│  │  Pod 1  │  │  Pod 2  │  Kubelet  │
│  │Container│  │Container│           │
│  └─────────┘  └─────────┘           │
└──────────────────────────────────────┘
```

#### Key Kubernetes Objects

**1. Pod**
Smallest unit. Usually 1 container per pod.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: noveltracker-server
spec:
  containers:
    - name: server
      image: noveltracker-server:latest
      ports:
        - containerPort: 3000
```

**2. Deployment**
Manages multiple pods (replicas).

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: noveltracker-server
spec:
  replicas: 3 # Run 3 copies
  selector:
    matchLabels:
      app: noveltracker-server
  template:
    metadata:
      labels:
        app: noveltracker-server
    spec:
      containers:
        - name: server
          image: noveltracker-server:latest
          ports:
            - containerPort: 3000
```

**3. Service**
Stable network address for pods.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: noveltracker-server
spec:
  selector:
    app: noveltracker-server
  ports:
    - port: 80
      targetPort: 3000
  type: LoadBalancer
```

**4. Ingress**
Routes external traffic to services.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: noveltracker
spec:
  rules:
    - host: noveltracker.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: noveltracker-server
                port:
                  number: 80
```

**5. ConfigMap**
Configuration data (non-sensitive).

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: noveltracker-config
data:
  DATABASE_HOST: postgres
  PORT: "3000"
```

**6. Secret**
Sensitive data (passwords, tokens).

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: noveltracker-secrets
type: Opaque
data:
  DATABASE_PASSWORD: c2VjcmV0MTIz # base64 encoded
  JWT_SECRET: bXlzZWNyZXRrZXk=
```

#### kubectl Commands

**kubectl** = command-line tool for Kubernetes

**Common commands:**

```bash
# Apply configuration
kubectl apply -f deployment.yaml

# Get resources
kubectl get pods
kubectl get deployments
kubectl get services

# Describe (detailed info)
kubectl describe pod noveltracker-server-abc123

# Logs
kubectl logs noveltracker-server-abc123
kubectl logs -f noveltracker-server-abc123  # Follow

# Execute command in pod
kubectl exec -it noveltracker-server-abc123 -- sh

# Delete
kubectl delete pod noveltracker-server-abc123
kubectl delete deployment noveltracker-server

# Scale
kubectl scale deployment noveltracker-server --replicas=5

# Restart (rolling update)
kubectl rollout restart deployment noveltracker-server

# Check rollout status
kubectl rollout status deployment noveltracker-server

# Rollback
kubectl rollout undo deployment noveltracker-server
```

### Hands-On Task: Run NovelTracker on Kubernetes (Minikube)

#### Step 1: Install Minikube

Minikube = local Kubernetes for development.

```bash
# macOS
brew install minikube

# Start Minikube
minikube start

# Check status
minikube status

# Enable ingress addon
minikube addons enable ingress
```

#### Step 2: Create Kubernetes Manifests

Create: `k8s/namespace.yaml`

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: noveltracker
```

Create: `k8s/configmap.yaml`

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: noveltracker-config
  namespace: noveltracker
data:
  PORT: "3000"
  NODE_ENV: "production"
```

Create: `k8s/secret.yaml`

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: noveltracker-secrets
  namespace: noveltracker
type: Opaque
stringData: # Will be base64 encoded automatically
  DATABASE_URL: "postgresql://postgres:postgres@postgres:5432/noveltracker"
  JWT_SECRET: "your-secret-key"
```

Create: `k8s/postgres.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: postgres
  namespace: noveltracker
spec:
  replicas: 1
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
        - name: postgres
          image: postgres:15-alpine
          env:
            - name: POSTGRES_DB
              value: noveltracker
            - name: POSTGRES_USER
              value: postgres
            - name: POSTGRES_PASSWORD
              value: postgres
          ports:
            - containerPort: 5432
          volumeMounts:
            - name: postgres-storage
              mountPath: /var/lib/postgresql/data
      volumes:
        - name: postgres-storage
          emptyDir: {} # For demo only; use PersistentVolume in production
---
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: noveltracker
spec:
  selector:
    app: postgres
  ports:
    - port: 5432
      targetPort: 5432
```

Create: `k8s/server-deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: noveltracker-server
  namespace: noveltracker
spec:
  replicas: 3
  selector:
    matchLabels:
      app: noveltracker-server
  template:
    metadata:
      labels:
        app: noveltracker-server
    spec:
      containers:
        - name: server
          image: your-dockerhub-username/noveltracker-server:latest
          ports:
            - containerPort: 3000
          env:
            - name: PORT
              valueFrom:
                configMapKeyRef:
                  name: noveltracker-config
                  key: PORT
            - name: NODE_ENV
              valueFrom:
                configMapKeyRef:
                  name: noveltracker-config
                  key: NODE_ENV
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: noveltracker-secrets
                  key: DATABASE_URL
            - name: JWT_SECRET
              valueFrom:
                secretKeyRef:
                  name: noveltracker-secrets
                  key: JWT_SECRET
          livenessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 10
            periodSeconds: 5
          readinessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 5
            periodSeconds: 3
          resources:
            requests:
              memory: "128Mi"
              cpu: "100m"
            limits:
              memory: "256Mi"
              cpu: "200m"
---
apiVersion: v1
kind: Service
metadata:
  name: noveltracker-server
  namespace: noveltracker
spec:
  selector:
    app: noveltracker-server
  ports:
    - port: 80
      targetPort: 3000
  type: LoadBalancer
```

Create: `k8s/ingress.yaml`

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: noveltracker
  namespace: noveltracker
spec:
  rules:
    - host: noveltracker.local
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: noveltracker-server
                port:
                  number: 80
```

#### Step 3: Build and Push Docker Image

```bash
# Build image
docker build -t your-dockerhub-username/noveltracker-server:latest -f app/docker/Dockerfile.server .

# Push to DockerHub
docker push your-dockerhub-username/noveltracker-server:latest
```

#### Step 4: Deploy to Kubernetes

```bash
# Apply all manifests
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/postgres.yaml
kubectl apply -f k8s/server-deployment.yaml
kubectl apply -f k8s/ingress.yaml

# Check everything is running
kubectl get all -n noveltracker

# Expected output:
# NAME                                       READY   STATUS    RESTARTS   AGE
# pod/postgres-xxx                           1/1     Running   0          1m
# pod/noveltracker-server-xxx                1/1     Running   0          1m
# pod/noveltracker-server-yyy                1/1     Running   0          1m
# pod/noveltracker-server-zzz                1/1     Running   0          1m
#
# NAME                              TYPE           CLUSTER-IP     EXTERNAL-IP   PORT(S)
# service/postgres                  ClusterIP      10.96.0.1      <none>        5432/TCP
# service/noveltracker-server       LoadBalancer   10.96.0.2      <pending>     80:30123/TCP
#
# NAME                                  READY   UP-TO-DATE   AVAILABLE   AGE
# deployment.apps/postgres              1/1     1            1           1m
# deployment.apps/noveltracker-server   3/3     3            3           1m
```

#### Step 5: Access the Application

```bash
# Get the service URL
minikube service noveltracker-server -n noveltracker --url

# Or use ingress
echo "$(minikube ip) noveltracker.local" | sudo tee -a /etc/hosts

# Test
curl http://noveltracker.local/health
```

#### Step 6: Experiment with Scaling

```bash
# Scale up
kubectl scale deployment noveltracker-server --replicas=5 -n noveltracker

# Watch pods being created
kubectl get pods -n noveltracker -w

# Scale down
kubectl scale deployment noveltracker-server --replicas=2 -n noveltracker

# Check which nodes pods are running on
kubectl get pods -n noveltracker -o wide
```

#### Step 7: Simulate a Failure

```bash
# Delete a pod
kubectl delete pod noveltracker-server-xxx -n noveltracker

# Kubernetes immediately creates a new one
kubectl get pods -n noveltracker -w
# You'll see the old pod Terminating and a new one ContainerCreating
```

#### Step 8: Rolling Update

```bash
# Update the image
docker build -t your-dockerhub-username/noveltracker-server:v2 -f app/docker/Dockerfile.server .
docker push your-dockerhub-username/noveltracker-server:v2

# Update deployment
kubectl set image deployment/noveltracker-server server=your-dockerhub-username/noveltracker-server:v2 -n noveltracker

# Watch the rollout
kubectl rollout status deployment/noveltracker-server -n noveltracker

# Kubernetes replaces pods one-by-one (zero downtime!)
```

### What to Observe

**High Availability:**

- 3 pods running
- Delete one → Kubernetes creates a new one
- Always 3 running (self-healing)

**Load Balancing:**

- Service distributes traffic across 3 pods
- Each request might hit a different pod

**Scaling:**

- Change replicas → pods added/removed
- Happens quickly (seconds)

**Rolling Updates:**

- New version deployed
- Old pods terminated one-by-one
- New pods created one-by-one
- Zero downtime

**Resource Limits:**

- Pods can't use more than 256Mi RAM
- Kubernetes kills pods that exceed limits

### Self-Check Questions

1. **What is the difference between Docker and Kubernetes?**
   - Answer: Docker runs containers on one machine; Kubernetes orchestrates containers across many machines

2. **What is a pod?**
   - Answer: The smallest deployable unit in Kubernetes, usually containing one container

3. **What is a deployment?**
   - Answer: Manages multiple replicas of pods and handles updates

4. **What is a service?**
   - Answer: Provides a stable network address for pods

5. **What happens if you delete a pod?**
   - Answer: Kubernetes automatically creates a new one to maintain desired replicas

6. **What is a rolling update?**
   - Answer: Gradually replacing old pods with new ones, ensuring zero downtime

---

**You now understand Kubernetes basics!** This is enough to run NovelTracker in a production Kubernetes cluster.

---

## Phase 12: GitOps with ArgoCD — Automated Deployment

---

### Core Concepts

#### What is GitOps?

**GitOps** = using Git as the single source of truth for infrastructure and applications.

**Traditional deployment:**

```
Developer → kubectl apply → Kubernetes
```

Problem: Who deployed what? When? Can't easily roll back.

**GitOps deployment:**

```
Developer → git push → ArgoCD watches repo → ArgoCD syncs to Kubernetes
```

Benefits: Git history = deployment history. Declarative. Auditable.

**Key principles:**

1. **Declarative** — describe desired state, not steps to achieve it
2. **Versioned** — all changes in Git commits
3. **Immutable** — don't edit running systems, change Git
4. **Automatic** — system converges to desired state

#### What is ArgoCD?

**ArgoCD** = Kubernetes controller that watches Git repos and syncs changes.

**How it works:**

1. You push Kubernetes manifests to Git
2. ArgoCD polls Git every 3 minutes (or webhook)
3. ArgoCD compares Git (desired) vs Kubernetes (actual)
4. If different, ArgoCD syncs (applies changes)
5. If manual changes in Kubernetes, ArgoCD reverts them

**Example workflow:**

```bash
# Change replicas in Git
sed -i 's/replicas: 3/replicas: 5/' k8s/server-deployment.yaml
git commit -m "Scale to 5 replicas"
git push

# ArgoCD detects change (within 3 minutes)
# ArgoCD applies change to Kubernetes
# 2 new pods are created automatically
```

**Benefits:**

- **Audit trail** — git log shows who changed what
- **Easy rollback** — git revert + ArgoCD syncs
- **Consistency** — multiple clusters stay in sync
- **Self-healing** — manual changes are reverted
- **Preview** — see diff before syncing

#### ArgoCD Architecture

**Components:**

**Application** — represents one Git repo deployed to one cluster
**Project** — groups applications
**Repo Server** — clones Git repos
**Application Controller** — syncs applications
**UI/CLI** — interface for users

**Sync states:**

- **Synced** — Git matches Kubernetes ✅
- **OutOfSync** — Git differs from Kubernetes ⚠️
- **Unknown** — ArgoCD can't determine

**Health states:**

- **Healthy** — all pods running ✅
- **Progressing** — deployment in progress 🔄
- **Degraded** — some pods failing ❌
- **Suspended** — intentionally stopped ⏸️

#### Sync Strategies

**Manual sync:**

- You click "Sync" button
- Good for production (require approval)

**Automatic sync:**

- ArgoCD syncs automatically on Git changes
- Good for dev/staging

**Auto-prune:**

- Delete Kubernetes resources removed from Git
- Dangerous if misconfigured

**Self-heal:**

- Revert manual changes to Kubernetes
- Enforces Git as source of truth

### Hands-On Task: Deploy NovelTracker with ArgoCD

#### Step 1: Install ArgoCD

```bash
# Create namespace
kubectl create namespace argocd

# Install ArgoCD
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml

# Wait for pods to be ready
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=argocd-server -n argocd --timeout=300s

# Check installation
kubectl get pods -n argocd
```

#### Step 2: Access ArgoCD UI

```bash
# Get initial admin password
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d

# Port forward to access UI
kubectl port-forward svc/argocd-server -n argocd 8080:443

# Open browser: https://localhost:8080
# Username: admin
# Password: (from above command)

# Or use CLI
brew install argocd
argocd login localhost:8080
```

#### Step 3: Push Kubernetes Manifests to Git

Organize your repo:

```
NovelTracker/
├── k8s/
│   ├── base/              # Base manifests
│   │   ├── namespace.yaml
│   │   ├── configmap.yaml
│   │   ├── secret.yaml
│   │   ├── postgres.yaml
│   │   └── server-deployment.yaml
│   ├── overlays/          # Environment-specific
│   │   ├── dev/
│   │   │   └── kustomization.yaml
│   │   ├── staging/
│   │   │   └── kustomization.yaml
│   │   └── prod/
│   │       └── kustomization.yaml
```

Create: `k8s/base/kustomization.yaml`

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

resources:
  - namespace.yaml
  - configmap.yaml
  - secret.yaml
  - postgres.yaml
  - server-deployment.yaml
```

Create: `k8s/overlays/dev/kustomization.yaml`

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

bases:
  - ../../base

namePrefix: dev-

replicas:
  - name: noveltracker-server
    count: 1 # Only 1 replica in dev

images:
  - name: noveltracker-server
    newTag: dev-latest
```

Create: `k8s/overlays/prod/kustomization.yaml`

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

bases:
  - ../../base

namePrefix: prod-

replicas:
  - name: noveltracker-server
    count: 5 # 5 replicas in prod

images:
  - name: noveltracker-server
    newTag: v1.0.0 # Specific version
```

Commit and push:

```bash
git add k8s/
git commit -m "Add Kubernetes manifests for ArgoCD"
git push origin main
```

#### Step 4: Create ArgoCD Application

**Option A: Using UI**

1. Click "New App"
2. Application Name: `noveltracker-dev`
3. Project: `default`
4. Sync Policy: `Automatic`
5. Repository URL: `https://github.com/youruser/noveltracker`
6. Path: `k8s/overlays/dev`
7. Cluster: `https://kubernetes.default.svc`
8. Namespace: `noveltracker`
9. Click "Create"

**Option B: Using YAML**

Create: `argocd/noveltracker-dev.yaml`

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: noveltracker-dev
  namespace: argocd
spec:
  project: default

  source:
    repoURL: https://github.com/youruser/noveltracker
    targetRevision: main
    path: k8s/overlays/dev

  destination:
    server: https://kubernetes.default.svc
    namespace: noveltracker

  syncPolicy:
    automated:
      prune: true # Delete resources removed from Git
      selfHeal: true # Revert manual changes
    syncOptions:
      - CreateNamespace=true

  ignoreDifferences:
    - group: apps
      kind: Deployment
      jsonPointers:
        - /spec/replicas # Ignore if HPA changes replicas
```

Apply:

```bash
kubectl apply -f argocd/noveltracker-dev.yaml
```

#### Step 5: Watch ArgoCD Sync

```bash
# CLI
argocd app get noveltracker-dev

# Output shows:
# Name:               noveltracker-dev
# Project:            default
# Server:             https://kubernetes.default.svc
# Namespace:          noveltracker
# URL:                https://localhost:8080/applications/noveltracker-dev
# Repo:               https://github.com/youruser/noveltracker
# Target:             main
# Path:               k8s/overlays/dev
# SyncWindow:         Sync Allowed
# Sync Policy:        Automated
# Sync Status:        Synced to main (abc123)
# Health Status:      Healthy

# Watch sync in real-time
argocd app sync noveltracker-dev --watch
```

**In UI:**

- Click on `noveltracker-dev`
- See visual graph of all resources
- Green = healthy, Yellow = progressing, Red = failed

#### Step 6: Make a Change via Git

```bash
# Change replicas
sed -i 's/count: 1/count: 2/' k8s/overlays/dev/kustomization.yaml

# Commit and push
git add k8s/overlays/dev/kustomization.yaml
git commit -m "Scale dev to 2 replicas"
git push origin main

# ArgoCD detects change within 3 minutes
# Or manually refresh:
argocd app sync noveltracker-dev

# Check pods
kubectl get pods -n noveltracker
# Now shows 2 pods instead of 1
```

#### Step 7: Rollback via Git

```bash
# Revert last commit
git revert HEAD
git push origin main

# ArgoCD syncs back to 1 replica
# No kubectl needed!
```

#### Step 8: Test Self-Heal

```bash
# Manually scale (breaking GitOps)
kubectl scale deployment dev-noveltracker-server --replicas=10 -n noveltracker

# Wait 3 minutes (or trigger sync)
argocd app sync noveltracker-dev

# ArgoCD reverts to 2 replicas (from Git)
kubectl get pods -n noveltracker
# Back to 2 pods
```

#### Step 9: Create Production Application

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: noveltracker-prod
  namespace: argocd
spec:
  project: default

  source:
    repoURL: https://github.com/youruser/noveltracker
    targetRevision: v1.0.0 # Specific tag, not main
    path: k8s/overlays/prod

  destination:
    server: https://kubernetes.default.svc
    namespace: noveltracker-prod

  syncPolicy:
    automated:
      prune: false # Manual delete in prod
      selfHeal: false # Manual changes allowed in prod
    syncOptions:
      - CreateNamespace=true
```

**Production workflow:**

1. Merge to main (dev auto-deploys)
2. Test in dev
3. Create Git tag: `git tag v1.0.0`
4. Push tag: `git push origin v1.0.0`
5. Update prod app to point to v1.0.0
6. Manually sync prod (requires approval)

### What to Observe

**Git as source of truth:**

- All changes go through Git
- Git history = deployment history
- Easy audit: `git log k8s/`

**Automatic sync:**

- Push to Git → ArgoCD syncs (within 3 minutes)
- No kubectl needed
- Consistent across environments

**Self-healing:**

- Manual changes are reverted
- System always matches Git

**Visual feedback:**

- ArgoCD UI shows resource graph
- See dependencies (Service → Deployment → Pods)
- Health status at a glance

**Rollback:**

- `git revert` → ArgoCD syncs old version
- No downtime
- Safe rollback

### ArgoCD Best Practices

**1. Use Git tags for production:**

```yaml
targetRevision: v1.0.0 # Not main
```

**2. Separate repos or folders:**

```
app-repo/        (application code)
infra-repo/      (Kubernetes manifests)
```

**3. Use Kustomize or Helm:**

- DRY (Don't Repeat Yourself)
- Environment-specific configs

**4. Sync windows:**

```yaml
syncPolicy:
  syncWindows:
    - kind: allow
      schedule: "0 22 * * *" # Only sync at 10 PM
      duration: 1h
```

**5. Progressive delivery with Argo Rollouts:**

- Canary deployments
- Blue-green deployments
- Automatic rollback on errors

**6. Notifications:**

```yaml
# Slack notification on sync
apiVersion: v1
kind: ConfigMap
metadata:
  name: argocd-notifications-cm
data:
  trigger.on-sync-succeeded: |
    - send: [slack-webhook]
```

### Self-Check Questions

1. **What is GitOps?**
   - Answer: Using Git as the single source of truth for infrastructure; changes go through Git, not kubectl

2. **What does ArgoCD do?**
   - Answer: Watches Git repos and syncs changes to Kubernetes automatically

3. **What is the difference between synced and healthy?**
   - Answer: Synced = Git matches Kubernetes; Healthy = all pods are running

4. **What is self-heal?**
   - Answer: ArgoCD reverts manual changes to match Git

5. **Why use Git tags for production?**
   - Answer: Specific versions are more stable than tracking main/master branch

6. **How do you rollback with ArgoCD?**
   - Answer: Git revert the commit, ArgoCD syncs the old version

---

## Phase 13: Monitoring with Grafana & Prometheus

---

### Core Concepts

#### What is Observability?

**Observability** = understanding what your application is doing.

**Three pillars:**

**1. Metrics** (numbers)

- CPU usage: 45%
- Request rate: 100 req/sec
- Error rate: 0.5%

**2. Logs** (text)

- "User 123 logged in"
- "Failed to connect to database"
- "Novel created: Solaris"

**3. Traces** (distributed)

- Request flows through: Frontend → API → Database
- Shows latency at each step

**NovelTracker observability:**

- **Metrics:** How many novels created per hour?
- **Logs:** Which errors are happening?
- **Traces:** Why is /api/novels slow?

#### What is Prometheus?

**Prometheus** = time-series database for metrics.

**How it works:**

1. **Scrape** — Prometheus pulls metrics from your app every 15 seconds
2. **Store** — saves time-series data (timestamp + value)
3. **Query** — PromQL language to aggregate/analyze
4. **Alert** — triggers alerts when thresholds are crossed

**Metrics format:**

```
# HELP http_requests_total Total HTTP requests
# TYPE http_requests_total counter
http_requests_total{method="GET",path="/api/novels",status="200"} 1234
http_requests_total{method="POST",path="/api/novels",status="201"} 567
http_requests_total{method="POST",path="/api/novels",status="400"} 12
```

**Metric types:**

**Counter** — only increases (resets on restart)

```
http_requests_total
novels_created_total
```

**Gauge** — goes up and down

```
active_users
memory_usage_bytes
```

**Histogram** — distribution of values

```
http_request_duration_seconds
```

**Summary** — like histogram but calculated client-side

#### What is Grafana?

**Grafana** = visualization tool for metrics.

**What it does:**

- Connects to data sources (Prometheus, MySQL, etc.)
- Creates dashboards with graphs
- Shows metrics in real-time
- Sends alerts

**Dashboard example:**

```
┌──────────────────────────────────────┐
│  NovelTracker Dashboard              │
├──────────────────────────────────────┤
│  [Graph: Requests/sec over time]     │
│  [Graph: Error rate]                 │
│  [Graph: Response time p95]          │
│  [Number: Active users]              │
│  [Table: Top 10 errors]              │
└──────────────────────────────────────┘
```

#### Key Metrics for NovelTracker

**Application metrics:**

- `novels_created_total` — count
- `novels_deleted_total` — count
- `users_registered_total` — count
- `http_request_duration_seconds` — histogram
- `http_requests_total` — counter by status code

**Infrastructure metrics:**

- `container_cpu_usage_seconds_total`
- `container_memory_usage_bytes`
- `node_disk_io_bytes_total`

**Business metrics:**

- Daily active users
- Novels created per day
- Most popular genres

#### PromQL (Prometheus Query Language)

**Basic queries:**

```promql
# Current value
http_requests_total

# Filter by label
http_requests_total{method="POST"}

# Rate (requests per second)
rate(http_requests_total[5m])

# Sum across all pods
sum(rate(http_requests_total[5m]))

# Group by status code
sum by (status) (rate(http_requests_total[5m]))

# Percentage
sum(rate(http_requests_total{status="500"}[5m])) / sum(rate(http_requests_total[5m])) * 100

# 95th percentile latency
histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))
```

**Time ranges:**

- `[5m]` — last 5 minutes
- `[1h]` — last 1 hour
- `[1d]` — last 1 day

**Aggregations:**

- `sum()` — total
- `avg()` — average
- `max()` — maximum
- `min()` — minimum
- `count()` — count

### Hands-On Task: Add Monitoring to NovelTracker

#### Step 1: Add Prometheus Client to Backend

```bash
npm install --workspace app/server prom-client
```

Create: `app/server/src/metrics.js`

```javascript
import client from "prom-client";

// Collect default metrics (CPU, memory, etc.)
client.collectDefaultMetrics({ timeout: 5000 });

// Custom metrics

// Counter: Total novels created
export const novelsCreatedTotal = new client.Counter({
  name: "novels_created_total",
  help: "Total number of novels created",
  labelNames: ["user_id"],
});

// Counter: Total HTTP requests
export const httpRequestsTotal = new client.Counter({
  name: "http_requests_total",
  help: "Total HTTP requests",
  labelNames: ["method", "path", "status"],
});

// Histogram: HTTP request duration
export const httpRequestDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "Duration of HTTP requests in seconds",
  labelNames: ["method", "path", "status"],
  buckets: [0.1, 0.5, 1, 2, 5], // Response time buckets
});

// Gauge: Active users (example)
export const activeUsers = new client.Gauge({
  name: "active_users",
  help: "Number of currently active users",
});

// Get registry to expose metrics
export const register = client.register;
```

#### Step 2: Instrument Your Code

Modify: `app/server/src/index.js`

```javascript
import express from "express";
import { register, httpRequestsTotal, httpRequestDuration } from "./metrics.js";

const app = express();

// Middleware to track metrics
app.use((req, res, next) => {
  const start = Date.now();

  res.on("finish", () => {
    const duration = (Date.now() - start) / 1000;

    httpRequestsTotal.inc({
      method: req.method,
      path: req.route?.path || req.path,
      status: res.statusCode,
    });

    httpRequestDuration.observe(
      {
        method: req.method,
        path: req.route?.path || req.path,
        status: res.statusCode,
      },
      duration,
    );
  });

  next();
});

// Metrics endpoint
app.get("/metrics", async (req, res) => {
  res.set("Content-Type", register.contentType);
  res.end(await register.metrics());
});

// ... rest of your app
```

Modify: `app/server/src/routes/novels.js`

```javascript
import { novelsCreatedTotal } from "../metrics.js";

router.post("/novels", requireAuth, async (req, res) => {
  try {
    // ... create novel logic ...

    // Increment counter
    novelsCreatedTotal.inc({ user_id: req.userId });

    res.status(201).json(novel);
  } catch (err) {
    // ... error handling
  }
});
```

#### Step 3: Test Metrics Endpoint

```bash
# Start server
npm run dev:server

# Check metrics
curl http://localhost:3000/metrics

# Output:
# # HELP process_cpu_user_seconds_total Total user CPU time spent in seconds.
# # TYPE process_cpu_user_seconds_total counter
# process_cpu_user_seconds_total 0.123456
#
# # HELP novels_created_total Total number of novels created
# # TYPE novels_created_total counter
# novels_created_total{user_id="123"} 5
#
# # HELP http_requests_total Total HTTP requests
# # TYPE http_requests_total counter
# http_requests_total{method="GET",path="/api/novels",status="200"} 10
# http_requests_total{method="POST",path="/api/novels",status="201"} 3
```

#### Step 4: Deploy Prometheus to Kubernetes

Create: `k8s/prometheus/prometheus-config.yaml`

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-config
  namespace: monitoring
data:
  prometheus.yml: |
    global:
      scrape_interval: 15s
      evaluation_interval: 15s

    scrape_configs:
      # Scrape Prometheus itself
      - job_name: 'prometheus'
        static_configs:
          - targets: ['localhost:9090']
      
      # Scrape NovelTracker backend
      - job_name: 'noveltracker-server'
        kubernetes_sd_configs:
          - role: pod
            namespaces:
              names:
                - noveltracker
        relabel_configs:
          - source_labels: [__meta_kubernetes_pod_label_app]
            action: keep
            regex: noveltracker-server
          - source_labels: [__meta_kubernetes_pod_ip]
            action: replace
            target_label: __address__
            replacement: $1:3000
```

Create: `k8s/prometheus/prometheus-deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: prometheus
  namespace: monitoring
spec:
  replicas: 1
  selector:
    matchLabels:
      app: prometheus
  template:
    metadata:
      labels:
        app: prometheus
    spec:
      containers:
        - name: prometheus
          image: prom/prometheus:latest
          args:
            - "--config.file=/etc/prometheus/prometheus.yml"
            - "--storage.tsdb.path=/prometheus"
          ports:
            - containerPort: 9090
          volumeMounts:
            - name: config
              mountPath: /etc/prometheus
            - name: storage
              mountPath: /prometheus
      volumes:
        - name: config
          configMap:
            name: prometheus-config
        - name: storage
          emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: prometheus
  namespace: monitoring
spec:
  selector:
    app: prometheus
  ports:
    - port: 9090
      targetPort: 9090
  type: LoadBalancer
```

Deploy:

```bash
kubectl create namespace monitoring
kubectl apply -f k8s/prometheus/

# Access Prometheus UI
kubectl port-forward svc/prometheus -n monitoring 9090:9090
# Open http://localhost:9090
```

#### Step 5: Deploy Grafana

Create: `k8s/grafana/grafana-deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: grafana
  namespace: monitoring
spec:
  replicas: 1
  selector:
    matchLabels:
      app: grafana
  template:
    metadata:
      labels:
        app: grafana
    spec:
      containers:
        - name: grafana
          image: grafana/grafana:latest
          ports:
            - containerPort: 3000
          env:
            - name: GF_SECURITY_ADMIN_USER
              value: admin
            - name: GF_SECURITY_ADMIN_PASSWORD
              value: admin
          volumeMounts:
            - name: storage
              mountPath: /var/lib/grafana
      volumes:
        - name: storage
          emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: grafana
  namespace: monitoring
spec:
  selector:
    app: grafana
  ports:
    - port: 3000
      targetPort: 3000
  type: LoadBalancer
```

Deploy:

```bash
kubectl apply -f k8s/grafana/

# Access Grafana UI
kubectl port-forward svc/grafana -n monitoring 3000:3000
# Open http://localhost:3000
# Login: admin / admin
```

#### Step 6: Add Prometheus Data Source

1. Grafana UI → Configuration → Data Sources
2. Add data source → Prometheus
3. URL: `http://prometheus.monitoring.svc.cluster.local:9090`
4. Click "Save & Test"

#### Step 7: Create Dashboard

**Manual:**

1. Create → Dashboard
2. Add panel
3. Query: `rate(http_requests_total[5m])`
4. Legend: `{{method}} {{path}} {{status}}`
5. Save

**Import pre-built dashboard:**

1. Create → Import
2. Dashboard ID: `1860` (Node Exporter Full)
3. Select Prometheus data source
4. Import

**Create NovelTracker dashboard:**

```json
{
  "dashboard": {
    "title": "NovelTracker Metrics",
    "panels": [
      {
        "title": "Requests per Second",
        "targets": [
          {
            "expr": "sum(rate(http_requests_total[5m])) by (status)"
          }
        ]
      },
      {
        "title": "Error Rate",
        "targets": [
          {
            "expr": "sum(rate(http_requests_total{status=~\"5..\"}[5m])) / sum(rate(http_requests_total[5m])) * 100"
          }
        ]
      },
      {
        "title": "Response Time (p95)",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))"
          }
        ]
      },
      {
        "title": "Novels Created Today",
        "targets": [
          {
            "expr": "increase(novels_created_total[24h])"
          }
        ]
      }
    ]
  }
}
```

#### Step 8: Set Up Alerts

Create: `k8s/prometheus/alert-rules.yaml`

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-alerts
  namespace: monitoring
data:
  alerts.yml: |
    groups:
      - name: noveltracker
        interval: 30s
        rules:
          # High error rate
          - alert: HighErrorRate
            expr: sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.05
            for: 5m
            labels:
              severity: critical
            annotations:
              summary: "High error rate detected"
              description: "Error rate is {{ $value | humanizePercentage }}"
          
          # Slow responses
          - alert: SlowResponses
            expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 2
            for: 5m
            labels:
              severity: warning
            annotations:
              summary: "95th percentile response time > 2s"
          
          # Pod down
          - alert: PodDown
            expr: up{job="noveltracker-server"} == 0
            for: 1m
            labels:
              severity: critical
            annotations:
              summary: "NovelTracker pod is down"
```

Configure AlertManager:

```yaml
# Add to prometheus.yml
alerting:
  alertmanagers:
    - static_configs:
        - targets: ["alertmanager:9093"]

rule_files:
  - /etc/prometheus/alerts.yml
```

### What to Observe

**In Prometheus:**

- Query metrics
- See time-series graphs
- Check targets (is scraping working?)

**In Grafana:**

- Beautiful dashboards
- Multiple panels
- Real-time updates
- Different visualization types (graph, gauge, table)

**Generate load and watch:**

```bash
# Generate traffic
for i in {1..1000}; do
  curl -X POST http://localhost:3000/api/novels \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"author":"Test","polishTitle":"Test","originalTitle":"Test","yearPublished":2020,"genres":["Fiction"]}'
done

# Watch dashboard update in real-time
# Requests per second increases
# Novels created counter goes up
```

**Trigger an alert:**

```bash
# Break the app (cause 500 errors)
# Watch alert fire in Prometheus
# Receive notification (if configured)
```

### Self-Check Questions

1. **What are the three pillars of observability?**
   - Answer: Metrics, logs, traces

2. **What is the difference between a counter and a gauge?**
   - Answer: Counter only increases (resets on restart); gauge goes up and down

3. **What does Prometheus do?**
   - Answer: Scrapes metrics from applications and stores them as time-series data

4. **What does Grafana do?**
   - Answer: Visualizes metrics in dashboards with graphs and charts

5. **What is a histogram used for?**
   - Answer: Measuring distribution of values (e.g., request duration)

6. **What is PromQL?**
   - Answer: Prometheus Query Language for aggregating and analyzing metrics

---

## Phase 14: Load Balancing & Auto-Scaling

---

### Core Concepts

#### Scaling Strategies

**Vertical Scaling (Scale Up)**

- Bigger server (more CPU/RAM)
- Pros: Simple
- Cons: Expensive, single point of failure, limited

**Horizontal Scaling (Scale Out)**

- More servers (replicas)
- Pros: Cheaper, fault-tolerant, unlimited
- Cons: Need load balancer, stateless apps

**NovelTracker:** Use horizontal scaling (Kubernetes makes this easy)

#### What is Load Balancing?

**Load balancer** = distributes traffic across multiple servers.

**Without load balancer:**

```
User → Server 1 (overloaded!)
        Server 2 (idle)
        Server 3 (idle)
```

**With load balancer:**

```
User → Load Balancer → Server 1 (balanced)
                     → Server 2 (balanced)
                     → Server 3 (balanced)
```

**Algorithms:**

**Round Robin** — cycle through servers

```
Request 1 → Server 1
Request 2 → Server 2
Request 3 → Server 3
Request 4 → Server 1  (back to first)
```

**Least Connections** — send to server with fewest active connections

```
Server 1: 10 connections
Server 2: 5 connections  ← Send here
Server 3: 8 connections
```

**IP Hash** — same client always goes to same server

```
hash(client_ip) % num_servers = server
```

Good for sessions without shared storage.

**Weighted** — some servers get more traffic

```
Server 1 (powerful): 50% of traffic
Server 2 (medium):   30% of traffic
Server 3 (weak):     20% of traffic
```

#### Kubernetes Load Balancing

**Service Types:**

**ClusterIP** — internal only

```yaml
type: ClusterIP
# Accessible only within cluster
```

**NodePort** — exposes on each node's IP

```yaml
type: NodePort
# Accessible at <NodeIP>:<NodePort>
```

**LoadBalancer** — cloud provider creates external LB

```yaml
type: LoadBalancer
# AWS creates ELB
# GCP creates Cloud Load Balancer
```

**Ingress** — HTTP/HTTPS routing (most flexible)

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
# Routes based on domain/path
```

#### Auto-Scaling in Kubernetes

**Horizontal Pod Autoscaler (HPA)**
Scales pods based on metrics.

**How it works:**

1. HPA checks metric (CPU, memory, custom)
2. If > target, add pods
3. If < target, remove pods
4. Cooldown period to prevent flapping

**Example:**

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: noveltracker-server
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: noveltracker-server
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70 # Keep CPU at 70%
```

**Scaling behavior:**

- CPU < 70% → scale down (slowly)
- CPU > 70% → scale up (quickly)

**Vertical Pod Autoscaler (VPA)**
Changes resource requests/limits.

**Cluster Autoscaler**
Adds/removes nodes to cluster.

### Hands-On Task: Add Auto-Scaling to NovelTracker

#### Step 1: Add Resource Requests/Limits

Modify: `k8s/server-deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: noveltracker-server
spec:
  replicas: 2 # Initial replicas
  template:
    spec:
      containers:
        - name: server
          image: noveltracker-server:latest
          resources:
            requests: # Minimum guaranteed
              cpu: 100m # 0.1 CPU
              memory: 128Mi
            limits: # Maximum allowed
              cpu: 500m # 0.5 CPU
              memory: 512Mi
```

**What this means:**

- Kubernetes guarantees 100m CPU + 128Mi RAM
- Pod can use up to 500m CPU + 512Mi RAM
- If exceeds limits, pod is killed (OOMKilled)

Apply:

```bash
kubectl apply -f k8s/server-deployment.yaml
```

#### Step 2: Install Metrics Server

```bash
# Metrics server collects resource usage
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml

# Wait for it to start
kubectl wait --for=condition=ready pod -l k8s-app=metrics-server -n kube-system --timeout=60s

# Test
kubectl top nodes
kubectl top pods -n noveltracker
```

Output:

```
NAME                          CPU(cores)   MEMORY(bytes)
noveltracker-server-abc123    45m          98Mi
noveltracker-server-def456    52m          102Mi
```

#### Step 3: Create Horizontal Pod Autoscaler

Create: `k8s/server-hpa.yaml`

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: noveltracker-server-hpa
  namespace: noveltracker
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: noveltracker-server
  minReplicas: 2
  maxReplicas: 10
  metrics:
    # Scale based on CPU
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
    # Scale based on memory
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 80
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300 # Wait 5 min before scaling down
      policies:
        - type: Percent
          value: 50 # Remove max 50% of pods at once
          periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 0 # Scale up immediately
      policies:
        - type: Percent
          value: 100 # Double the pods at once
          periodSeconds: 15
```

Apply:

```bash
kubectl apply -f k8s/server-hpa.yaml

# Check HPA
kubectl get hpa -n noveltracker

# Output:
# NAME                       REFERENCE                    TARGETS    MINPODS   MAXPODS   REPLICAS   AGE
# noveltracker-server-hpa    Deployment/noveltracker-server   15%/70%    2         10        2          1m
```

#### Step 4: Generate Load to Trigger Scaling

Install load testing tool:

```bash
brew install hey

# Or
npm install -g autocannon
```

Generate load:

```bash
# Using hey (10,000 requests, 50 concurrent)
hey -z 300s -c 50 -m POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"author":"Load Test","polishTitle":"Test","originalTitle":"Test","yearPublished":2020,"genres":["Fiction"]}' \
  http://your-service-url/api/novels

# Using autocannon
autocannon -d 300 -c 50 -m POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -b '{"author":"Load Test",...}' \
  http://your-service-url/api/novels
```

Watch scaling:

```bash
# Terminal 1: Watch HPA
watch kubectl get hpa -n noveltracker

# Terminal 2: Watch pods
watch kubectl get pods -n noveltracker

# Terminal 3: Watch resource usage
watch kubectl top pods -n noveltracker
```

**What you'll see:**

1. CPU usage increases (15% → 80%)
2. HPA detects high CPU
3. HPA adds pods (2 → 4 → 6 → 8)
4. CPU per pod decreases (spread across more pods)
5. Load test ends
6. After 5 minutes, HPA removes pods (8 → 6 → 4 → 2)

#### Step 5: Custom Metrics Scaling

Scale based on request rate (not just CPU):

Create: `k8s/server-hpa-custom.yaml`

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: noveltracker-server-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: noveltracker-server
  minReplicas: 2
  maxReplicas: 10
  metrics:
    # Scale based on requests per second
    - type: Pods
      pods:
        metric:
          name: http_requests_per_second
        target:
          type: AverageValue
          averageValue: "1000" # 1000 req/s per pod
```

Requires Prometheus Adapter to expose custom metrics.

#### Step 6: Configure Ingress with Load Balancing

Create: `k8s/ingress.yaml`

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: noveltracker
  namespace: noveltracker
  annotations:
    # Nginx annotations
    nginx.ingress.kubernetes.io/rewrite-target: /
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/rate-limit: "100" # 100 req/sec per IP

    # Load balancing algorithm
    nginx.ingress.kubernetes.io/upstream-hash-by: "$request_uri" # Consistent hash
spec:
  rules:
    - host: noveltracker.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: noveltracker-server
                port:
                  number: 80
  tls:
    - hosts:
        - noveltracker.com
      secretName: noveltracker-tls
```

Apply:

```bash
kubectl apply -f k8s/ingress.yaml
```

#### Step 7: Test Load Balancing

```bash
# Make multiple requests
for i in {1..20}; do
  curl -s http://noveltracker.com/health | grep -o "pod: [^\"]*"
done

# Output shows different pods:
# pod: noveltracker-server-abc123
# pod: noveltracker-server-def456
# pod: noveltracker-server-abc123
# pod: noveltracker-server-ghi789
# (Round-robin across pods)
```

Add hostname to response:

```javascript
// app/server/src/index.js
import os from "os";

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    pod: os.hostname(),
  });
});
```

### What to Observe

**HPA in action:**

1. Low load → 2 pods
2. High load → HPA scales up
3. CPU per pod decreases (load distributed)
4. Load ends → HPA waits (stabilization)
5. HPA scales down after 5 minutes

**Load balancer distributing traffic:**

- Each request hits a different pod (round-robin)
- No single pod is overloaded
- If one pod fails, traffic goes to others

**Resource limits:**

- Pod using > 512Mi RAM → OOMKilled
- Kubernetes restarts it automatically
- HPA may add more pods to compensate

**Cost optimization:**

- Scale down during low traffic (save money)
- Scale up during high traffic (maintain performance)

### Load Testing Best Practices

**1. Realistic load:**

```bash
# Not realistic (too fast):
for i in {1..10000}; do curl ...; done

# Realistic (gradual):
hey -z 300s -c 50 -q 10  # 10 req/sec ramping up
```

**2. Monitor while testing:**

- CPU/memory usage
- Error rate
- Response time
- Database connections

**3. Stress test to find limits:**

- Increase load until app breaks
- Find bottleneck (CPU? Memory? Database?)
- Optimize bottleneck
- Test again

**4. Test auto-scaling delay:**

- How long until new pods are ready?
- Is it fast enough for traffic spikes?

### Self-Check Questions

1. **What is horizontal scaling?**
   - Answer: Adding more servers/pods to handle load

2. **What does a load balancer do?**
   - Answer: Distributes traffic across multiple servers

3. **What is the difference between resource requests and limits?**
   - Answer: Requests are guaranteed minimum; limits are maximum allowed

4. **How does HPA decide when to scale?**
   - Answer: Compares current metric (e.g., CPU) to target; scales if too high or too low

5. **Why is there a stabilization window for scaling down?**
   - Answer: To prevent rapid scaling up/down (flapping) on fluctuating load

6. **What happens if a pod exceeds its memory limit?**
   - Answer: Kubernetes kills it (OOMKilled) and restarts it

---

**Congratulations!** You've completed Phase 14. NovelTracker can now handle traffic spikes and scale automatically.

**Remaining phases (15-17) will cover database replication, advanced topics (microservices, Redis, WebSockets), and security hardening.**

---

## Phase 15: Database Replication & Backups

---

### Core Concepts

#### Why Replicate Databases?

**Problems with a single database:**

1. **Single point of failure** — database crashes = app down
2. **Limited read capacity** — one server can only handle so many queries
3. **No disaster recovery** — data loss if disk fails
4. **Maintenance downtime** — can't update database without stopping app

**Replication solves these problems.**

#### Primary-Replica Replication

**Architecture:**

```
              writes
App ────────────────────> Primary DB
      reads              /         \
App <────────────────── /           \
                       ↓             ↓
                   Replica 1     Replica 2
                   (read-only)   (read-only)
```

**Primary (Master):**

- Accepts writes (INSERT, UPDATE, DELETE)
- Sends changes to replicas

**Replica (Slave/Standby):**

- Receives changes from primary
- Serves read queries (SELECT)
- Cannot accept writes

**Benefits:**

- **High availability** — if primary fails, promote a replica
- **Read scaling** — spread read load across replicas
- **Backups** — backup from replica (doesn't impact primary)
- **Analytics** — run expensive queries on replica

#### Replication Methods

**Synchronous Replication:**

```
App writes → Primary writes → Wait for replica to write → Confirm to app
```

- Slow (wait for replica)
- Zero data loss

**Asynchronous Replication:**

```
App writes → Primary writes → Confirm to app immediately
                            → Replica writes later
```

- Fast (don't wait)
- Potential data loss (if primary fails before replica catches up)

**Semi-Synchronous:**

```
Wait for at least 1 replica, don't wait for all
```

- Balance between speed and safety

#### Replication Lag

**Replication lag** = time for changes to reach replica.

**Example:**

```
Time 0:00 — Write to primary: "Novel created"
Time 0:01 — Replica receives change
Time 0:02 — Read from replica: "Novel not found!"  ← Lag!
```

**Lag causes:**

- Network latency
- Replica is slower hardware
- Replica is processing heavy query

**Handling lag in app:**

```javascript
// After write, read from primary (not replica)
const novel = await createNovel(data); // Write to primary
const freshNovel = await getNovel(novel.id, { usePrimary: true }); // Read from primary

// Or wait before reading
await sleep(100); // 100ms delay
const freshNovel = await getNovel(novel.id); // Read from replica
```

#### PostgreSQL Replication

**Streaming Replication:**

- Primary streams Write-Ahead Log (WAL) to replicas
- Replicas replay WAL to stay in sync

**Logical Replication:**

- Replicate specific tables/databases
- Can replicate between different PostgreSQL versions
- Good for selective replication

**NovelTracker uses:** Streaming replication (simpler, faster)

#### Backups vs Replication

**Replication ≠ Backup!**

**Replication:**

- Real-time copy
- If you accidentally DELETE data, replica deletes it too
- Not protection against user errors or corruption

**Backup:**

- Point-in-time snapshot
- Can restore to yesterday, last week, etc.
- Protection against user errors, corruption, ransomware

**You need BOTH!**

#### Backup Strategies

**Full Backup:**

- Complete copy of database
- Slow, large file
- Do weekly

**Incremental Backup:**

- Only changes since last backup
- Fast, small files
- Do daily/hourly

**Point-in-Time Recovery (PITR):**

- Restore to any moment in time
- Requires WAL archiving
- Example: Restore to 10:30 AM yesterday

**Backup schedule example:**

```
Sunday:    Full backup
Monday:    Incremental
Tuesday:   Incremental
Wednesday: Incremental
Thursday:  Incremental
Friday:    Incremental
Saturday:  Incremental
Sunday:    Full backup (delete old incrementals)
```

### Hands-On Task: Set Up PostgreSQL Replication

#### Step 1: Create Primary Database

Already done! Your current PostgreSQL is the primary.

#### Step 2: Configure Primary for Replication

SSH to your server and edit PostgreSQL config:

```bash
# Edit postgresql.conf
sudo nano /var/lib/postgresql/data/postgresql.conf

# Add/modify:
wal_level = replica  # Enable WAL for replication
max_wal_senders = 3  # Allow 3 replicas
wal_keep_size = 64MB  # Keep 64MB of WAL files
```

Create replication user:

```sql
-- Connect to PostgreSQL
sudo -u postgres psql

-- Create replication user
CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'repl_password';

-- Exit
\q
```

Allow replication connections:

```bash
# Edit pg_hba.conf
sudo nano /var/lib/postgresql/data/pg_hba.conf

# Add line:
host    replication     replicator      0.0.0.0/0           md5
```

Restart PostgreSQL:

```bash
sudo systemctl restart postgresql
```

#### Step 3: Create Replica Server

Launch another EC2 instance (or use Docker locally):

```bash
# Docker example (for testing)
docker run -d --name postgres-replica \
  -e POSTGRES_PASSWORD=postgres \
  -p 5433:5432 \
  postgres:15-alpine
```

#### Step 4: Set Up Replica

On replica server:

```bash
# Stop PostgreSQL
sudo systemctl stop postgresql

# Remove existing data
sudo rm -rf /var/lib/postgresql/data/*

# Clone primary database using pg_basebackup
sudo -u postgres pg_basebackup \
  -h primary-db-host \
  -U replicator \
  -D /var/lib/postgresql/data \
  -P -R

# -P shows progress
# -R creates standby.signal and replication config
```

The `-R` flag automatically creates `standby.signal` file and adds to `postgresql.auto.conf`:

```
primary_conninfo = 'host=primary-db-host port=5432 user=replicator password=repl_password'
```

Start replica:

```bash
sudo systemctl start postgresql
```

#### Step 5: Verify Replication

On **primary**:

```sql
-- Check replication status
SELECT client_addr, state, sync_state FROM pg_stat_replication;

-- Output:
--   client_addr  |   state   | sync_state
-- ---------------+-----------+------------
--  10.0.1.50     | streaming | async
```

On **replica**:

```sql
-- Check if in recovery mode (read-only)
SELECT pg_is_in_recovery();
-- Should return: true

-- Check lag
SELECT EXTRACT(EPOCH FROM (now() - pg_last_xact_replay_timestamp())) AS lag_seconds;
-- Should be < 1 second
```

#### Step 6: Update Application to Use Replicas

Modify: `app/server/src/db.js`

```javascript
import pg from "pg";

// Primary database (for writes)
const primaryPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL_PRIMARY,
  max: 20,
});

// Replica databases (for reads)
const replicaPools = [
  new pg.Pool({
    connectionString: process.env.DATABASE_URL_REPLICA1,
    max: 20,
  }),
  new pg.Pool({
    connectionString: process.env.DATABASE_URL_REPLICA2,
    max: 20,
  }),
];

// Round-robin index for replicas
let replicaIndex = 0;

// Get a replica connection (load balanced)
function getReplicaPool() {
  const pool = replicaPools[replicaIndex];
  replicaIndex = (replicaIndex + 1) % replicaPools.length;
  return pool;
}

// Execute write query (always primary)
export async function queryWrite(text, params) {
  return primaryPool.query(text, params);
}

// Execute read query (use replica)
export async function queryRead(text, params, options = {}) {
  const pool = options.usePrimary ? primaryPool : getReplicaPool();
  return pool.query(text, params);
}

// For transactions (always primary)
export async function getClient() {
  return primaryPool.connect();
}

export const db = {
  queryWrite,
  queryRead,
  getClient,
};
```

Update routes:

```javascript
// app/server/src/routes/novels.js

// CREATE (write to primary)
router.post('/novels', async (req, res) => {
  const result = await db.queryWrite(
    'INSERT INTO novels (...) VALUES (...) RETURNING *',
    [...]
  );
  // ...
});

// LIST (read from replica)
router.get('/novels', async (req, res) => {
  const result = await db.queryRead(
    'SELECT * FROM novels WHERE user_id = $1',
    [req.userId]
  );
  // ...
});

// GET ONE (read from replica, unless just created)
router.get('/novels/:id', async (req, res) => {
  // If this is immediately after create, use primary to avoid lag
  const usePrimary = req.query.fresh === 'true';

  const result = await db.queryRead(
    'SELECT * FROM novels WHERE id = $1',
    [req.params.id],
    { usePrimary }
  );
  // ...
});
```

Update `.env`:

```bash
DATABASE_URL_PRIMARY=postgresql://postgres:postgres@primary-db:5432/noveltracker
DATABASE_URL_REPLICA1=postgresql://postgres:postgres@replica1-db:5432/noveltracker
DATABASE_URL_REPLICA2=postgresql://postgres:postgres@replica2-db:5432/noveltracker
```

#### Step 7: Test Replication

```bash
# Terminal 1: Watch replica lag
watch -n 1 "psql -h replica1-db -U postgres -d noveltracker -c \"SELECT EXTRACT(EPOCH FROM (now() - pg_last_xact_replay_timestamp())) AS lag_seconds;\""

# Terminal 2: Create novels on primary
for i in {1..100}; do
  curl -X POST http://localhost:3000/api/novels \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"author\":\"Test $i\",\"polishTitle\":\"Test\",\"originalTitle\":\"Test\",\"yearPublished\":2020,\"genres\":[\"Fiction\"]}"
  sleep 0.1
done

# Terminal 3: Read from replica
curl http://localhost:3000/api/novels

# Should see all 100 novels (may have <1 second delay)
```

#### Step 8: Automated Backups

**Using pg_dump:**

Create: `scripts/backup.sh`

```bash
#!/bin/bash

BACKUP_DIR=/backups/postgresql
DATE=$(date +%Y%m%d_%H%M%S)
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/noveltracker"

# Create backup directory
mkdir -p $BACKUP_DIR

# Full backup
pg_dump $DATABASE_URL -F c -f $BACKUP_DIR/noveltracker_$DATE.dump

# Compress
gzip $BACKUP_DIR/noveltracker_$DATE.dump

# Delete backups older than 30 days
find $BACKUP_DIR -name "*.dump.gz" -mtime +30 -delete

echo "Backup completed: noveltracker_$DATE.dump.gz"
```

Make executable:

```bash
chmod +x scripts/backup.sh
```

Schedule with cron:

```bash
crontab -e

# Add line (daily at 2 AM):
0 2 * * * /path/to/scripts/backup.sh >> /var/log/backup.log 2>&1
```

**Using AWS RDS Automated Backups:**

If using RDS:

1. AWS Console → RDS → Your database → Modify
2. Backup retention period: 7 days
3. Backup window: 03:00-04:00 UTC
4. Enable automatic backups
5. Save changes

RDS automatically:

- Takes daily snapshots
- Keeps transaction logs for PITR
- Allows restore to any point within retention period

#### Step 9: Test Backup Restoration

```bash
# Restore from backup
pg_restore -d noveltracker_restored -C noveltracker_20240115_020000.dump.gz

# Or create new database from backup
createdb noveltracker_restored
pg_restore -d noveltracker_restored noveltracker_20240115_020000.dump.gz

# Verify data
psql noveltracker_restored -c "SELECT COUNT(*) FROM novels;"
```

#### Step 10: Failover (Promote Replica to Primary)

If primary fails:

```bash
# On replica server:

# 1. Promote replica to primary
sudo -u postgres pg_ctl promote -D /var/lib/postgresql/data

# 2. Replica is now read-write
psql -c "SELECT pg_is_in_recovery();"
# Should return: false

# 3. Update app to use new primary
# Change DATABASE_URL_PRIMARY to point to this server

# 4. Restart app
docker restart noveltracker-server
```

**Automated failover tools:**

- **Patroni** — high availability manager
- **repmgr** — replication manager
- **AWS RDS Multi-AZ** — automatic failover

### What to Observe

**Replication working:**

- Write to primary
- Immediately read from replica (< 1 second lag)
- Data appears on replica

**Load distribution:**

- Primary: 100% writes, some reads
- Replicas: 0% writes, most reads
- Primary CPU lower (reads offloaded)

**Failover:**

- Primary goes down
- Promote replica
- App reconnects to new primary
- Downtime: seconds to minutes

**Backups:**

- Daily backup created
- File size reasonable (~100MB for 10K novels)
- Old backups deleted automatically

### Self-Check Questions

1. **What is the difference between replication and backup?**
   - Answer: Replication is real-time copy; backup is point-in-time snapshot

2. **What is replication lag?**
   - Answer: Time delay for changes to reach replica from primary

3. **Why use replicas for read queries?**
   - Answer: Offload read traffic from primary, improve performance, scale read capacity

4. **What is synchronous vs asynchronous replication?**
   - Answer: Synchronous waits for replica before confirming; asynchronous doesn't wait

5. **Can you write to a replica?**
   - Answer: No, replicas are read-only in PostgreSQL streaming replication

6. **What is pg_basebackup?**
   - Answer: Tool to clone a PostgreSQL database for creating a replica

---

## Phase 16: Advanced Topics — Microservices, Redis, WebSockets

---

### Core Concepts

#### Monolith vs Microservices

**Monolith** — one application, one codebase, one deployment.

```
┌─────────────────────────────┐
│      NovelTracker App       │
│  ┌────────┬──────┬────────┐ │
│  │ Auth   │Novels│Comments│ │
│  └────────┴──────┴────────┘ │
│      Single Database         │
└─────────────────────────────┘
```

**Pros:**

- Simple to develop
- Simple to deploy
- Simple to test
- Low latency (all in one process)

**Cons:**

- Hard to scale (must scale everything)
- One bug can crash everything
- Hard to update (must redeploy all)
- Large codebase

**Microservices** — many small applications, each doing one thing.

```
┌──────────┐    ┌──────────┐    ┌──────────┐
│Auth      │    │Novels    │    │Comments  │
│Service   │    │Service   │    │Service   │
│          │    │          │    │          │
│  DB      │    │  DB      │    │  DB      │
└──────────┘    └──────────┘    └──────────┘
```

**Pros:**

- Scale independently
- Deploy independently
- Different tech stacks per service
- Isolate failures

**Cons:**

- Complex to develop
- Complex to deploy
- Complex to test
- Network latency between services
- Data consistency challenges

**When to use microservices:**

- Large team (>20 developers)
- Different scaling needs per feature
- Need to deploy frequently
- Clear bounded contexts

**When NOT to use microservices:**

- Small team (<5 developers)
- Simple domain
- Learning phase (start monolith, split later)

**NovelTracker:** Start monolith, consider microservices if:

- Auth service needs different scaling than Novels
- Want to rewrite Comments in Python while keeping rest in Node
- Team splits into sub-teams per feature

#### What is Redis?

**Redis** = in-memory key-value store (like a super-fast dictionary in RAM).

**Use cases:**

**1. Caching:**

```
User requests novel → Check Redis → Found → Return (fast!)
                                  → Not found → Query PostgreSQL → Cache in Redis → Return
```

**2. Session storage:**

```
User logs in → Store session in Redis → Fast session lookups
```

**3. Rate limiting:**

```
Request from IP → Increment counter in Redis → Check if > limit → Block if exceeded
```

**4. Real-time data:**

```
Leaderboards, counters, pub/sub messaging
```

**Redis data types:**

**String:**

```bash
SET user:123:name "John"
GET user:123:name  # Returns: "John"
```

**Hash:**

```bash
HSET novel:123 title "Solaris" author "Stanisław Lem"
HGET novel:123 title  # Returns: "Solaris"
HGETALL novel:123     # Returns: {title: "Solaris", author: "Stanisław Lem"}
```

**List:**

```bash
LPUSH queue:jobs "process-image" "send-email"
RPOP queue:jobs  # Returns: "send-email" (FIFO queue)
```

**Set:**

```bash
SADD user:123:genres "SciFi" "Fantasy"
SMEMBERS user:123:genres  # Returns: ["SciFi", "Fantasy"]
```

**Sorted Set:**

```bash
ZADD leaderboard 1000 "user1" 500 "user2"
ZRANGE leaderboard 0 9  # Top 10
```

**TTL (Time-To-Live):**

```bash
SET session:abc123 "user-data" EX 3600  # Expires in 1 hour
TTL session:abc123  # Returns: seconds remaining
```

#### WebSockets

**HTTP** — client asks, server responds, connection closes.

```
Client: "Give me novels"
Server: "Here they are"
[connection closes]
```

**WebSocket** — persistent connection, bi-directional.

```
Client: connects
Server: "Welcome!"
Client: "Show me novels"
Server: "Here they are"
[connection stays open]
Server: "New novel added!" (server-initiated!)
Client: "Thanks!"
```

**Use cases:**

- **Chat** — real-time messages
- **Live updates** — notifications, feeds
- **Collaborative editing** — Google Docs-style
- **Gaming** — multiplayer, low latency

**WebSocket protocol:**

```
Client: HTTP Upgrade request
Server: 101 Switching Protocols
[Both switch to WebSocket protocol]
[Messages flow both ways]
```

**Socket.IO** — library that wraps WebSockets with fallbacks (long polling if WebSocket unavailable).

### Hands-On Task 1: Add Redis Caching

#### Step 1: Install Redis

```bash
# macOS
brew install redis
brew services start redis

# Or Docker
docker run -d --name redis -p 6379:6379 redis:alpine

# Test
redis-cli ping
# Should return: PONG
```

#### Step 2: Add Redis to Application

```bash
npm install --workspace app/server redis
```

Create: `app/server/src/cache.js`

```javascript
import { createClient } from "redis";

const client = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
});

client.on("error", (err) => console.error("Redis Client Error", err));
client.on("connect", () => console.log("Connected to Redis"));

await client.connect();

// Cache a novel
export async function cacheNovel(id, novel) {
  const key = `novel:${id}`;
  await client.set(key, JSON.stringify(novel), {
    EX: 3600, // Expire after 1 hour
  });
}

// Get cached novel
export async function getCachedNovel(id) {
  const key = `novel:${id}`;
  const cached = await client.get(key);
  return cached ? JSON.parse(cached) : null;
}

// Invalidate cache
export async function invalidateNovelCache(id) {
  const key = `novel:${id}`;
  await client.del(key);
}

// Invalidate user's novels list
export async function invalidateUserNovelsCache(userId) {
  const key = `user:${userId}:novels`;
  await client.del(key);
}

export { client };
```

#### Step 3: Use Cache in Routes

Modify: `app/server/src/routes/novels.js`

```javascript
import { cacheNovel, getCachedNovel, invalidateNovelCache, invalidateUserNovelsCache } from "../cache.js";

// GET one novel (with caching)
router.get("/novels/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    // Try cache first
    let novel = await getCachedNovel(id);

    if (novel) {
      console.log("Cache HIT for novel", id);
      return res.json(novel);
    }

    console.log("Cache MISS for novel", id);

    // Cache miss — query database
    const result = await db.queryRead("SELECT * FROM novels WHERE id = $1 AND user_id = $2", [id, req.userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "not_found",
        message: "Novel not found",
      });
    }

    novel = result.rows[0];

    // Store in cache
    await cacheNovel(id, novel);

    res.json(novel);
  } catch (err) {
    console.error("Error fetching novel:", err);
    res.status(500).json({
      error: "server_error",
      message: "Failed to fetch novel",
    });
  }
});

// UPDATE (invalidate cache)
router.put("/novels/:id", requireAuth, async (req, res) => {
  try {
    // ... update logic ...

    // Invalidate cache
    await invalidateNovelCache(req.params.id);
    await invalidateUserNovelsCache(req.userId);

    res.json(updatedNovel);
  } catch (err) {
    // ... error handling
  }
});

// DELETE (invalidate cache)
router.delete("/novels/:id", requireAuth, async (req, res) => {
  try {
    // ... delete logic ...

    // Invalidate cache
    await invalidateNovelCache(req.params.id);
    await invalidateUserNovelsCache(req.userId);

    res.status(204).send();
  } catch (err) {
    // ... error handling
  }
});
```

#### Step 4: Test Caching

```bash
# Terminal 1: Watch Redis
redis-cli MONITOR

# Terminal 2: Make requests
# First request (cache miss)
curl http://localhost:3000/api/novels/123
# Server logs: "Cache MISS for novel 123"
# Redis shows: SET novel:123 ...

# Second request (cache hit)
curl http://localhost:3000/api/novels/123
# Server logs: "Cache HIT for novel 123"
# Redis shows: GET novel:123
# Much faster!

# Check TTL
redis-cli TTL novel:123
# Returns: seconds remaining (< 3600)
```

#### Step 5: Rate Limiting with Redis

Create: `app/server/src/middleware/rateLimit.js`

```javascript
import { client } from "../cache.js";

export function rateLimit(options = {}) {
  const {
    windowMs = 60000, // 1 minute
    max = 100, // 100 requests per window
  } = options;

  return async (req, res, next) => {
    const key = `ratelimit:${req.ip}`;

    try {
      // Increment counter
      const current = await client.incr(key);

      // Set expiration on first request
      if (current === 1) {
        await client.expire(key, Math.ceil(windowMs / 1000));
      }

      // Check limit
      if (current > max) {
        return res.status(429).json({
          error: "rate_limit_exceeded",
          message: "Too many requests, please try again later",
        });
      }

      // Add headers
      res.set("X-RateLimit-Limit", max);
      res.set("X-RateLimit-Remaining", Math.max(0, max - current));

      next();
    } catch (err) {
      // If Redis fails, allow request (fail open)
      console.error("Rate limit error:", err);
      next();
    }
  };
}
```

Use in routes:

```javascript
import { rateLimit } from '../middleware/rateLimit.js';

// Apply to all API routes
app.use('/api', rateLimit({ windowMs: 60000, max: 100 }));

// Or specific routes
router.post('/novels', rateLimit({ windowMs: 60000, max: 10 }), requireAuth, ...);
```

### Hands-On Task 2: Add Real-Time Comments with WebSockets

#### Step 1: Install Socket.IO

```bash
npm install --workspace app/server socket.io
npm install --workspace app/client socket.io-client
```

#### Step 2: Add WebSocket Server

Modify: `app/server/src/index.js`

```javascript
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
  },
});

// WebSocket authentication middleware
io.use((socket, next) => {
  const token = socket.handshake.auth.token;

  if (!token) {
    return next(new Error("Authentication required"));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.userId = decoded.userId;
    next();
  } catch (err) {
    next(new Error("Invalid token"));
  }
});

// WebSocket connection
io.on("connection", (socket) => {
  console.log("User connected:", socket.userId);

  // Join novel room
  socket.on("join_novel", (novelId) => {
    socket.join(`novel:${novelId}`);
    console.log(`User ${socket.userId} joined novel ${novelId}`);
  });

  // Leave novel room
  socket.on("leave_novel", (novelId) => {
    socket.leave(`novel:${novelId}`);
  });

  // New comment
  socket.on("new_comment", async (data) => {
    const { novelId, text } = data;

    // Validate
    if (!text || text.length > 500) {
      socket.emit("error", { message: "Invalid comment" });
      return;
    }

    try {
      // Save to database
      const result = await db.queryWrite("INSERT INTO comments (novel_id, user_id, text) VALUES ($1, $2, $3) RETURNING *", [
        novelId,
        socket.userId,
        text,
      ]);

      const comment = result.rows[0];

      // Broadcast to all users in this novel room
      io.to(`novel:${novelId}`).emit("comment_added", {
        id: comment.id,
        novelId: comment.novel_id,
        userId: comment.user_id,
        text: comment.text,
        createdAt: comment.created_at,
      });
    } catch (err) {
      console.error("Error saving comment:", err);
      socket.emit("error", { message: "Failed to save comment" });
    }
  });

  // Typing indicator
  socket.on("typing", (novelId) => {
    socket.to(`novel:${novelId}`).emit("user_typing", {
      userId: socket.userId,
    });
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.userId);
  });
});

// Use httpServer instead of app.listen
httpServer.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
```

#### Step 3: Add Comments Table

Create migration: `app/server/migrations/003_create_comments.sql`

```sql
CREATE TABLE comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID REFERENCES novels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_comments_novel_id ON comments(novel_id);
CREATE INDEX idx_comments_created_at ON comments(created_at);
```

Run:

```bash
npm run migrate
```

#### Step 4: Add WebSocket Client (React)

Create: `app/client/src/hooks/useSocket.js`

```javascript
import { useEffect, useState } from "react";
import io from "socket.io-client";
import { useAuth } from "../context/AuthContext";

export function useSocket() {
  const [socket, setSocket] = useState(null);
  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;

    const newSocket = io("http://localhost:3000", {
      auth: {
        token,
      },
    });

    newSocket.on("connect", () => {
      console.log("Connected to WebSocket");
    });

    newSocket.on("error", (err) => {
      console.error("WebSocket error:", err);
    });

    setSocket(newSocket);

    return () => {
      newSocket.close();
    };
  }, [token]);

  return socket;
}
```

Create: `app/client/src/components/NovelComments.jsx`

```javascript
import { useState, useEffect, useRef } from "react";
import { useSocket } from "../hooks/useSocket";

function NovelComments({ novelId }) {
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [typingUsers, setTypingUsers] = useState([]);
  const socket = useSocket();
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    if (!socket) return;

    // Join novel room
    socket.emit("join_novel", novelId);

    // Listen for new comments
    socket.on("comment_added", (comment) => {
      setComments((prev) => [...prev, comment]);
    });

    // Listen for typing indicators
    socket.on("user_typing", (data) => {
      setTypingUsers((prev) => {
        if (!prev.includes(data.userId)) {
          return [...prev, data.userId];
        }
        return prev;
      });

      // Remove after 3 seconds
      setTimeout(() => {
        setTypingUsers((prev) => prev.filter((id) => id !== data.userId));
      }, 3000);
    });

    return () => {
      socket.emit("leave_novel", novelId);
      socket.off("comment_added");
      socket.off("user_typing");
    };
  }, [socket, novelId]);

  const handleTyping = () => {
    if (!socket) return;

    // Clear previous timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Emit typing event
    socket.emit("typing", novelId);

    // Don't emit again for 3 seconds
    typingTimeoutRef.current = setTimeout(() => {
      typingTimeoutRef.current = null;
    }, 3000);
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!socket || !newComment.trim()) return;

    socket.emit("new_comment", {
      novelId,
      text: newComment.trim(),
    });

    setNewComment("");
  };

  return (
    <div className="comments">
      <h3>Comments</h3>

      <div className="comments-list">
        {comments.map((comment) => (
          <div key={comment.id} className="comment">
            <strong>User {comment.userId.substring(0, 8)}:</strong>
            <p>{comment.text}</p>
            <small>{new Date(comment.createdAt).toLocaleString()}</small>
          </div>
        ))}
      </div>

      {typingUsers.length > 0 && <div className="typing-indicator">{typingUsers.length} user(s) typing...</div>}

      <form onSubmit={handleSubmit}>
        <input
          type="text"
          value={newComment}
          onChange={(e) => {
            setNewComment(e.target.value);
            handleTyping();
          }}
          placeholder="Write a comment..."
          maxLength={500}
        />
        <button type="submit">Send</button>
      </form>
    </div>
  );
}

export default NovelComments;
```

#### Step 5: Test Real-Time Comments

```bash
# Start server
npm run dev:server

# Start client (open 2 browser windows)
npm run dev:client

# Window 1: User A
# - Login
# - Open a novel
# - Type a comment

# Window 2: User B
# - Login
# - Open same novel
# - See "1 user typing..."
# - See comment appear instantly when User A sends it
```

### What to Observe

**Redis caching:**

- First request: slow (database query)
- Second request: fast (cache hit)
- Update novel: cache invalidated
- Next request: slow again (cache miss)

**Rate limiting:**

- Send 100 requests quickly
- 101st request: 429 Too Many Requests
- Wait 1 minute
- Can send 100 more

**WebSockets:**

- Multiple users see updates instantly
- No page refresh needed
- Bi-directional communication
- Typing indicators in real-time

### Self-Check Questions

1. **What is the difference between a monolith and microservices?**
   - Answer: Monolith is one application; microservices are many small independent services

2. **What is Redis used for?**
   - Answer: In-memory caching, session storage, rate limiting, real-time data

3. **What is the difference between HTTP and WebSocket?**
   - Answer: HTTP is request-response; WebSocket is persistent bi-directional connection

4. **Why cache data in Redis?**
   - Answer: Speed up reads, reduce database load, improve performance

5. **When would you use WebSockets?**
   - Answer: Real-time features like chat, live updates, notifications, collaborative editing

6. **What is cache invalidation?**
   - Answer: Removing stale data from cache when underlying data changes

---

## Phase 17: Security Best Practices

---

### Core Concepts

#### Defense in Depth

**Security is layers**, not a single wall.

```
Layer 1: Network (Firewall)
Layer 2: Transport (HTTPS)
Layer 3: Application (Input validation)
Layer 4: Database (Parameterized queries)
Layer 5: Access Control (Authentication/Authorization)
Layer 6: Monitoring (Detect attacks)
```

If attacker bypasses one layer, others still protect.

#### OWASP Top 10 (2021)

**Top web application security risks:**

**1. Broken Access Control**
Users can access data they shouldn't.

**Example:**

```
GET /api/novels/123  (User A's novel)
# User B can access it!
```

**Fix:** Check ownership before returning data.

**2. Cryptographic Failures**
Sensitive data exposed (passwords, credit cards).

**Example:**

- Storing passwords in plain text
- Transmitting data over HTTP (not HTTPS)

**Fix:** Hash passwords, use HTTPS, encrypt sensitive data.

**3. Injection**
Attacker injects malicious code (SQL, OS commands).

**Example:**

```javascript
// DANGEROUS:
db.query(`SELECT * FROM users WHERE email = '${email}'`);
// If email is: ' OR '1'='1
// Query becomes: SELECT * FROM users WHERE email = '' OR '1'='1'
// Returns ALL users!
```

**Fix:** Use parameterized queries.

**4. Insecure Design**
Fundamental flaws in architecture.

**Example:**

- Password reset without rate limiting (brute force)
- No logging/monitoring (can't detect attacks)

**Fix:** Think security from design phase.

**5. Security Misconfiguration**
Default passwords, unnecessary features enabled.

**Example:**

- Using default admin/admin credentials
- Debug mode enabled in production
- Unnecessary ports open

**Fix:** Harden configuration, disable unused features.

**6. Vulnerable Components**
Using outdated libraries with known vulnerabilities.

**Example:**

- Using Express 3.0 (released 2012, many vulnerabilities)

**Fix:** Keep dependencies updated, audit regularly.

**7. Authentication Failures**
Weak password policies, session hijacking.

**Example:**

- No password requirements (allow "123456")
- Sessions don't expire
- No MFA

**Fix:** Strong passwords, MFA, secure session management.

**8. Software & Data Integrity**
Unverified updates, insecure CI/CD.

**Example:**

- npm install from untrusted registry
- No code review before deploy

**Fix:** Verify package integrity, secure CI/CD pipeline.

**9. Logging & Monitoring Failures**
Can't detect or respond to attacks.

**Example:**

- No logs of failed login attempts
- No alerts on suspicious activity

**Fix:** Comprehensive logging, real-time monitoring, alerts.

**10. Server-Side Request Forgery (SSRF)**
Attacker makes server request internal resources.

**Example:**

```
POST /api/fetch-url
{ "url": "http://localhost:9000/admin" }
# Server fetches internal admin page and returns it!
```

**Fix:** Validate URLs, whitelist allowed domains.

### Hands-On Task: Harden NovelTracker

#### Step 1: Input Validation

Install validator:

```bash
npm install --workspace app/server validator
```

Create: `app/server/src/middleware/validate.js`

```javascript
import validator from "validator";

export function validateNovel(req, res, next) {
  const { author, polishTitle, originalTitle, yearPublished, genres } = req.body;

  // Required fields
  if (!author || !polishTitle || !originalTitle || !yearPublished || !genres) {
    return res.status(400).json({
      error: "validation_error",
      message: "Missing required fields",
    });
  }

  // Sanitize strings
  req.body.author = validator.escape(validator.trim(author));
  req.body.polishTitle = validator.escape(validator.trim(polishTitle));
  req.body.originalTitle = validator.escape(validator.trim(originalTitle));

  // Validate lengths
  if (!validator.isLength(req.body.author, { min: 1, max: 255 })) {
    return res.status(400).json({
      error: "validation_error",
      message: "Author must be 1-255 characters",
    });
  }

  // Validate year
  if (!validator.isInt(String(yearPublished), { min: 1000, max: 9999 })) {
    return res.status(400).json({
      error: "validation_error",
      message: "Year must be 1000-9999",
    });
  }

  // Validate genres
  if (!Array.isArray(genres) || genres.length === 0) {
    return res.status(400).json({
      error: "validation_error",
      message: "Genres must be a non-empty array",
    });
  }

  const allowedGenres = ["Fantasy", "Science Fiction", "Horror" /* ... */];
  for (const genre of genres) {
    if (!allowedGenres.includes(genre)) {
      return res.status(400).json({
        error: "validation_error",
        message: `Invalid genre: ${genre}`,
      });
    }
  }

  next();
}
```

Use in routes:

```javascript
router.post("/novels", requireAuth, validateNovel, async (req, res) => {
  // Input is now validated and sanitized
});
```

#### Step 2: Security Headers

Install helmet:

```bash
npm install --workspace app/server helmet
```

Use in app:

```javascript
import helmet from "helmet";

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:"],
      },
    },
    hsts: {
      maxAge: 31536000, // 1 year
      includeSubDomains: true,
      preload: true,
    },
  }),
);
```

**What helmet does:**

- **X-Frame-Options** — prevent clickjacking
- **X-Content-Type-Options** — prevent MIME sniffing
- **Strict-Transport-Security** — force HTTPS
- **Content-Security-Policy** — prevent XSS
- **X-XSS-Protection** — legacy XSS protection

#### Step 3: CORS Configuration

```javascript
import cors from "cors";

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
```

**Don't do this:**

```javascript
app.use(cors({ origin: "*" })); // Allows ANY website!
```

#### Step 4: Rate Limiting (Already Covered in Phase 16)

Ensure rate limits on sensitive endpoints:

```javascript
// Aggressive rate limit on auth endpoints
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, max: 5 }));

// Normal rate limit on API
app.use("/api", rateLimit({ windowMs: 60000, max: 100 }));
```

#### Step 5: Secrets Management

**Don't do this:**

```javascript
const JWT_SECRET = "my-secret-key"; // Hardcoded!
```

**Do this:**

```javascript
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error("JWT_SECRET not set!");
  process.exit(1);
}
```

**Production:** Use AWS Secrets Manager, HashiCorp Vault, etc.

```javascript
import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";

const client = new SecretsManagerClient({ region: "us-east-1" });

async function getSecret(secretName) {
  const response = await client.send(new GetSecretValueCommand({ SecretId: secretName }));
  return JSON.parse(response.SecretString);
}

const secrets = await getSecret("noveltracker/prod");
process.env.JWT_SECRET = secrets.JWT_SECRET;
process.env.DATABASE_URL = secrets.DATABASE_URL;
```

#### Step 6: Audit Dependencies

```bash
# Check for vulnerabilities
npm audit

# Fix automatically (if possible)
npm audit fix

# Check outdated packages
npm outdated

# Update packages
npm update
```

**Use Dependabot or Renovate** for automated PRs when dependencies update.

#### Step 7: Secure Headers in Responses

```javascript
app.use((req, res, next) => {
  // Don't leak technology stack
  res.removeHeader("X-Powered-By");

  // Cache control for sensitive data
  if (req.path.startsWith("/api/")) {
    res.set("Cache-Control", "no-store");
  }

  next();
});
```

#### Step 8: Logging & Monitoring

```javascript
import winston from "winston";

const logger = winston.createLogger({
  level: "info",
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: "error.log", level: "error" }),
    new winston.transports.File({ filename: "combined.log" }),
  ],
});

// Log security events
app.use("/api/auth/login", (req, res, next) => {
  const originalSend = res.send;

  res.send = function (data) {
    if (res.statusCode === 401) {
      logger.warn("Failed login attempt", {
        email: req.body.email,
        ip: req.ip,
        timestamp: new Date(),
      });
    }

    originalSend.apply(res, arguments);
  };

  next();
});
```

**Alert on suspicious activity:**

- Many failed logins from one IP → potential brute force
- SQL injection patterns in logs
- Unusual traffic spikes

#### Step 9: Secure Deployment Checklist

**Before deploying to production:**

✅ **Environment:**

- [ ] `NODE_ENV=production`
- [ ] All secrets in environment variables (not code)
- [ ] `.env` file not committed to git

✅ **HTTPS:**

- [ ] SSL certificate installed
- [ ] HTTP redirects to HTTPS
- [ ] HSTS header enabled

✅ **Dependencies:**

- [ ] `npm audit` returns no critical vulnerabilities
- [ ] All dependencies up to date

✅ **Authentication:**

- [ ] Passwords hashed with bcrypt (cost factor ≥10)
- [ ] JWT secrets are strong (≥32 random bytes)
- [ ] Sessions expire

✅ **Input Validation:**

- [ ] All user input validated
- [ ] SQL injection impossible (parameterized queries)
- [ ] XSS impossible (inputs escaped)

✅ **Access Control:**

- [ ] All endpoints check authentication
- [ ] Ownership verified before showing data

✅ **Rate Limiting:**

- [ ] Rate limits on all API endpoints
- [ ] Aggressive limits on auth endpoints

✅ **Monitoring:**

- [ ] Logs collected centrally
- [ ] Alerts configured for security events
- [ ] Metrics tracked (Prometheus/Grafana)

✅ **Backups:**

- [ ] Database backed up daily
- [ ] Backups tested (can restore)

✅ **Headers:**

- [ ] Security headers configured (Helmet)
- [ ] CORS limited to known origins

✅ **Firewall:**

- [ ] Only necessary ports open (80, 443, 22)
- [ ] SSH key-only (no password auth)
- [ ] Database not publicly accessible

### What to Observe

**Input validation working:**

- Try SQL injection → blocked
- Try XSS → escaped
- Try invalid data → 400 error

**Rate limiting working:**

- 100 requests quickly → works
- 101st request → 429 error

**Security headers:**

```bash
curl -I https://noveltracker.com
# Check for:
# Strict-Transport-Security
# X-Content-Type-Options
# X-Frame-Options
```

**Dependency vulnerabilities:**

```bash
npm audit
# 0 vulnerabilities
```

### Security Tools

**Static Analysis:**

- **ESLint** — code quality
- **SonarQube** — security vulnerabilities
- **Snyk** — dependency vulnerabilities

**Dynamic Analysis:**

- **OWASP ZAP** — web app scanner
- **Burp Suite** — penetration testing

**Monitoring:**

- **Fail2ban** — ban IPs after failed attempts
- **Cloudflare** — DDoS protection, WAF

### Self-Check Questions

1. **What is defense in depth?**
   - Answer: Multiple layers of security, so if one fails, others still protect

2. **What is the most common web vulnerability?**
   - Answer: Broken access control (OWASP #1)

3. **How do you prevent SQL injection?**
   - Answer: Use parameterized queries, never concatenate user input into SQL

4. **What is XSS?**
   - Answer: Cross-Site Scripting; attacker injects malicious JavaScript

5. **Why use HTTPS?**
   - Answer: Encrypts data in transit, prevents eavesdropping and tampering

6. **What is rate limiting and why is it important?**
   - Answer: Limits requests per time period; prevents brute force attacks and abuse

---

**🎉 CONGRATULATIONS! 🎉**

You've completed all 17 phases of the NovelTracker Complete Learning Guide!

You now understand:

- ✅ Web fundamentals (HTTP, APIs, JSON)
- ✅ Local development (npm, PostgreSQL, .env)
- ✅ Backend (Express, SQL, REST)
- ✅ Frontend (React, components, state)
- ✅ Testing (Playwright, Newman, TDD)
- ✅ Git (version control, branches, merges)
- ✅ Docker (containers, images, docker-compose)
- ✅ Jenkins (CI/CD, automated pipelines)
- ✅ AWS (EC2, RDS, S3, cloud deployment)
- ✅ HTTPS (SSL certificates, Let's Encrypt, Nginx)
- ✅ Authentication (JWT, password hashing, security)
- ✅ Kubernetes (orchestration, pods, scaling)
- ✅ ArgoCD (GitOps, automated deployment)
- ✅ Monitoring (Grafana, Prometheus, metrics)
- ✅ Load Balancing & Auto-Scaling (HPA, Ingress)
- ✅ Database Replication & Backups (high availability)
- ✅ Advanced Topics (microservices, Redis, WebSockets)
- ✅ Security (OWASP Top 10, hardening, best practices)

**What's next?**

- Build NovelTracker using your agents (`/spec-test`, `/spec-implement`)
- Deploy to production
- Add more features (view novels, edit, delete, comments)
- Scale to handle thousands of users
- Monitor and optimize
- Keep learning!

**You're now equipped to:**

- Understand technical discussions with your team
- Make architectural decisions
- Review code and infrastructure
- Debug problems across the stack
- Explain complex concepts to others

**Welcome to the world of modern web development!** 🚀

---

# APPENDIX

**KEY RULE:** Always check `STATUS.md` before doing anything. It tells you exactly what stage you're at and what to do next.

### Month 1: Learn Fundamentals + Build First Feature

1. ✅ **Check STATUS.md** (see current stage)
2. ✅ Read Phases 0-3 (understand concepts)
3. ✅ Set up local environment (Phase 1 hands-on)
4. ✅ `/spec-test novels/create-novel` (agents write tests)
5. ✅ Study the generated tests (compare to Phase 4)
6. ✅ `/spec-implement novels/create-novel` (agents write code)
7. ✅ Study the generated code (compare to Phases 2-3)
8. ✅ Phase 5: Commit everything with Git

**Result:** Working create-novel feature, you understand the stack

### Month 2: Infrastructure

1. ✅ Phase 6: Containerize with Docker
2. ✅ Phase 7: Set up Jenkins CI/CD
3. ✅ Phase 8: Deploy to AWS
4. ✅ Phase 9: Add HTTPS

**Result:** NovelTracker is live on the internet with https://noveltracker.com

### Month 3: Add More Features

1. ✅ Specify auth feature (write plain language)
2. ✅ Let agents build it (`/spec-analyse` → `/spec-implement`)
3. ✅ Read Phase 10 to understand what agents built
4. ✅ Specify view/edit/delete features
5. ✅ Let agents build them

**Result:** Full-featured application

### Month 4-6: Advanced Topics (Optional)

- Pick from Phases 11-17 based on your needs
- Each phase is independent
- You can skip what you don't need

---

## Key Principles

---

### Q: Should I let agents build everything?

**A:** For features (create-novel, auth, etc.): **Yes, let agents build.**
For infrastructure (Docker, Jenkins, AWS): **No, do it yourself** to learn.

### Q: Do I need to understand the code agents write?

**A:** Yes! That's why you read the learning guide — to understand their output.

### Q: What if the agent's code differs from the tutorial?

**A:** Good! Compare them. Ask: "Why are these different? Which is better?"

### Q: Can I modify the agent's code?

**A:** Yes! But commit their work first (Git), then make changes in a new branch.

### Q: When should I read vs. do?

**A:**

- **Read first:** Phases 0, 2, 3 (concepts)
- **Do yourself:** Phases 1, 4-9 (infrastructure)
- **Mix both:** Features (agents build, you study)

### Q: What if I get stuck?

**A:**

1. Re-read the relevant phase
2. Check `STATUS.md` (what stage are you at?)
3. Run `/spec-test` or `/spec-implement` again
4. Look at git history: `git log --oneline`

### Q: How do I know I really understand something?

**A:** Can you explain it to someone else? Can you set it up from scratch?

---

## Your First Day Checklist

---

As you progress, update this checklist:

### Foundation

- [ ] Phase 0: Web fundamentals (read)
- [ ] Phase 1: Local setup (do)
- [ ] Phase 2: Backend concepts (read)
- [ ] Phase 3: Frontend concepts (read)

### First Feature (with Agents)

- [ ] `/spec-test novels/create-novel` (agent)
- [ ] `/spec-implement novels/create-novel` (agent)
- [ ] Study generated code (you)
- [ ] Phase 4: Understand tests (read)
- [ ] Phase 5: Commit with Git (do)

### Infrastructure

- [ ] Phase 6: Docker (do)
- [ ] Phase 7: Jenkins (do)
- [ ] Phase 8: AWS (do)
- [ ] Phase 9: HTTPS (do)

### More Features (with Agents)

- [ ] Auth feature (specify → agents build → you study Phase 10)
- [ ] View novels (specify → agents build)
- [ ] Edit novels (specify → agents build)
- [ ] Delete novels (specify → agents build)

### Advanced (Optional)

- [ ] Phase 11: Kubernetes
- [ ] Phase 12: ArgoCD
- [ ] Phase 13: Grafana
- [ ] Phase 14: Load balancing
- [ ] Phase 15: DB replication
- [ ] Phase 16: Advanced topics
- [ ] Phase 17: Security

---

## Final Advice

---

**You are learning TWO skills simultaneously:**

1. **Technical skills:** Docker, AWS, Jenkins, Git, etc.
   - Learn by doing (Phases 1, 4-9)
   - You MUST do these yourself

2. **Code understanding:** Express, React, SQL, tests
   - Learn by reading (Phases 2-3)
   - Learn by studying agent output
   - You DON'T need to write this yourself

**The magic:** Agents free you from writing boilerplate so you can focus on **understanding** and **infrastructure**.

**Your job:** Understand the full system, from user's browser to database, so you can:

- Make architectural decisions
- Review agent code
- Debug problems
- Explain to your team

## Good luck! 🚀
