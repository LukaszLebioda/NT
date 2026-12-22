# What has been done so far...

> **Learning Playwright?** Start with [Playwright from Scratch with TADA](PLAYWRIGHT_GUIDE.md). The exercises don't require the TADA demo site or a running NovelTracker app.

## Installation of dependencies

```bash
npm install # installs dependencies from all workspaces
```

## Setup of PostgreSQL

```bash
brew install postgresql@15
brew services start postgresql@16
brew services list # see if posrtgresql is running
brew services stop postgresql@16
brew services list # should show postgresql@16 started
createdb noveltracker_dev # Create a database for NovelTracker
psql noveltracker_dev # connect to db -> noveltracker_dev=#,
\dt # List all tables
\d novels # structure of the novels table
SELECT COUNT(*) FROM novels; # display novels
\q # exit
```

## Setup .env

DATABASE_URL=postgres://llebioda@localhost:5432/noveltracker
PORT=3000
VITE_PORT=5173
VITE_API_URL=http://localhost:3000

## Run database migrations

```bash
# This creates the tables in PostgreSQL
npm run migrate

# Check the tables were created
psql noveltracker_dev
\dt
# Should show: novels, novel_genres, etc.
\q
```

## Start the Backend Server & Frontend Server

```bash
npm run dev:server # Server is listening on port: 3000
npm run dev:client # Vite is ready on port
curl http://localhost:3000/health # {"status":"ok"}
curl http://localhost:5173 # Should return html
tree -L 3 -I node_modules # brew install tree
```

---

---

---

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
const author = "Olga Tokarczuk";
const title = "Bieguni";

const { rows } = await pool.query("SELECT * FROM novels WHERE author = $1 AND title_pl = $2", [author, title]);
```

`$1` and `$2` are PostgreSQL **placeholders**. The number tells PostgreSQL
which value to use from the array passed to `pool.query`. `$1` gets `author`
(array index `0`), and `$2` gets `title` (array index `1`). PostgreSQL matches
values by position, not by their JavaScript variable names.

Leave the placeholders unquoted: write `$1`, not `'$1'`. PostgreSQL receives
the query and the values separately, so a name like `O'Connor` stays data
instead of being interpreted as SQL syntax.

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

## Phase 2B: Monorepo Architecture — Managing Multiple Packages

---

### Core Concepts

#### What is a Monorepo?

**Monorepo** = one repository containing multiple projects/packages.

**NovelTracker is a monorepo:**

```
NovelTracker/
├── package.json              (root - defines workspaces)
├── node_modules/             (shared dependencies)
├── app/
│   ├── server/               (Express API - workspace 1)
│   │   ├── package.json
│   │   └── src/
│   ├── client/               (React frontend - workspace 2)
│   │   ├── package.json
│   │   └── src/
│   └── tests/                (E2E tests - workspace 3)
│       ├── package.json
│       └── e2e/
```

**vs Polyrepo** (separate repositories):

```
NovelTracker-server/     (repo 1)
NovelTracker-client/     (repo 2)
NovelTracker-tests/      (repo 3)
```

#### Monorepo vs Polyrepo

| Aspect             | **Monorepo**                                 | **Polyrepo**                             |
| ------------------ | -------------------------------------------- | ---------------------------------------- |
| **Code sharing**   | Easy (import from sibling package)           | Hard (publish to npm or git submodule)   |
| **Versioning**     | One version for all packages                 | Separate versions per repo               |
| **CI/CD**          | One pipeline can test/deploy all             | Separate pipelines per repo              |
| **Dependencies**   | Shared `node_modules/`                       | Duplicate dependencies                   |
| **Coordination**   | Easy (atomic commits across packages)        | Hard (coordinate PRs across repos)       |
| **Repo size**      | Large (all code in one place)                | Small (each repo focused)                |
| **Access control** | All-or-nothing (one repo = one access level) | Granular (separate permissions per repo) |

**Example: Atomic change across packages**

Monorepo (easy):

```bash
# One commit changes both server and client
git commit -am "Add genre filter: update API + UI"
# Server route: /api/novels?genre=SciFi
# Client component: <GenreFilter />
```

Polyrepo (hard):

```bash
# Two separate repos, two PRs, coordination needed
# 1. Update server repo (PR #1)
# 2. Wait for server deploy
# 3. Update client repo (PR #2)
# If server PR reverted, client breaks
```

#### Monorepo Tools

| Tool                | Description                               | Best For                            |
| ------------------- | ----------------------------------------- | ----------------------------------- |
| **npm workspaces**  | Built into npm 7+                         | Simple projects (like NovelTracker) |
| **Yarn workspaces** | Built into Yarn                           | Alternative to npm workspaces       |
| **pnpm workspaces** | Fast, disk-efficient                      | Large monorepos (saves disk space)  |
| **Turborepo**       | Smart caching, parallel builds            | Build optimization, speed           |
| **Nx**              | Full toolkit with generators              | Enterprise monorepos (Google-scale) |
| **Lerna**           | Legacy, mostly replaced by npm workspaces | Older projects                      |

**NovelTracker uses npm workspaces** (simplest, built-in).

### npm Workspaces Explained

#### How It Works

**Root package.json:**

```json
{
  "name": "noveltracker",
  "private": true,
  "workspaces": ["app/server", "app/client", "app/tests"],
  "scripts": {
    "dev:server": "npm --workspace app/server run dev",
    "dev:client": "npm --workspace app/client run dev",
    "test": "npm --workspace app/tests run test"
  },
  "devDependencies": {
    "eslint": "^8.0.0" // Shared across all workspaces
  }
}
```

**Workspace package.json (app/server/package.json):**

```json
{
  "name": "@noveltracker/server",
  "version": "1.0.0",
  "type": "module",
  "dependencies": {
    "express": "^4.18.0",
    "pg": "^8.11.0"
  },
  "scripts": {
    "dev": "node src/index.js"
  }
}
```

**When you run `npm install` at the root:**

1. npm reads `workspaces` field
2. Installs dependencies for all three workspaces
3. Creates **one shared** `node_modules/` at the root
4. Links workspace dependencies

**Result:**

```
NovelTracker/
├── node_modules/
│   ├── express/      (used by server)
│   ├── react/        (used by client)
│   ├── playwright/   (used by tests)
│   └── eslint/       (shared by all)
└── package-lock.json (single lockfile for entire repo)
```

#### Benefits of Shared node_modules

**Without workspaces (polyrepo):**

```
server/node_modules/     (500 MB)
  ├── express/
  └── lodash/

client/node_modules/     (800 MB)
  ├── react/
  └── lodash/            (duplicated!)

tests/node_modules/      (200 MB)
  └── playwright/

Total: 1.5 GB (lodash installed 2x)
```

**With workspaces (monorepo):**

```
node_modules/            (1.0 GB)
  ├── express/
  ├── react/
  ├── playwright/
  └── lodash/            (shared, only 1 copy)

Total: 1.0 GB (33% savings)
```

### Working with Workspaces

#### Run Commands per Workspace

```bash
# Run a script in one workspace
npm --workspace app/server run dev
npm --workspace app/client run dev
npm --workspace app/tests run test

# Or use shortcuts (defined in root package.json)
npm run dev:server
npm run dev:client
npm run test
```

#### Install Dependencies per Workspace

```bash
# Install in specific workspace
npm install express --workspace app/server

# Install in all workspaces
npm install lodash --workspaces

# Install in root (shared dev tool)
npm install eslint --save-dev  # Available to all workspaces
```

#### Run Commands in All Workspaces

```bash
# Run "test" script in all workspaces
npm run test --workspaces

# Run "build" in all workspaces
npm run build --workspaces

# If one workspace doesn't have that script, use --if-present
npm run build --workspaces --if-present
```

#### Link Between Workspaces (Internal Dependencies)

If `app/client` needs code from `app/server`:

**app/server/package.json:**

```json
{
  "name": "@noveltracker/server",
  "version": "1.0.0",
  "exports": {
    "./types": "./src/types.js"
  }
}
```

**app/client/package.json:**

```json
{
  "name": "@noveltracker/client",
  "dependencies": {
    "@noveltracker/server": "*"
  }
}
```

**app/client/src/api.js:**

```javascript
import { NovelSchema } from "@noveltracker/server/types";

// Now client can use server types
```

npm automatically symlinks `@noveltracker/server` to `../server/`.

### Hands-On: Understand NovelTracker's Monorepo

#### Step 1: Inspect Root package.json

```bash
cd /path/to/NovelTracker
cat package.json
```

You'll see:

```json
{
  "workspaces": ["app/server", "app/client", "app/tests"]
}
```

This tells npm: "Treat these three directories as separate packages."

#### Step 2: Inspect Workspace package.json Files

```bash
cat app/server/package.json
cat app/client/package.json
cat app/tests/package.json
```

Each has its own:

- Name (`@noveltracker/server`, etc.)
- Dependencies (Express vs React)
- Scripts (`dev`, `build`, `test`)

#### Step 3: See Where Dependencies Are Installed

```bash
# After npm install, check:
ls node_modules/ | grep -E "express|react|playwright"

# Output:
# express      (server dependency)
# react        (client dependency)
# playwright   (tests dependency)

# All in ONE shared folder
```

#### Step 4: Run Workspace Scripts

```bash
# Start server
npm --workspace app/server run dev

# Or use the root shortcut
npm run dev:server

# Start client (in another terminal)
npm run dev:client

# Run tests (in another terminal)
npm run test:e2e
```

#### Step 5: Add a New Workspace

Create a new package:

```bash
mkdir app/shared
cd app/shared

npm init -y

# Edit package.json:
{
  "name": "@noveltracker/shared",
  "version": "1.0.0",
  "type": "module",
  "exports": {
    "./utils": "./src/utils.js"
  }
}
```

Create code:

```bash
mkdir src
cat > src/utils.js << 'EOF'
export function formatYear(year) {
  return `Published: ${year}`;
}
EOF
```

Register workspace in root package.json:

```json
{
  "workspaces": ["app/server", "app/client", "app/tests", "app/shared"]
}
```

Reinstall to link:

```bash
npm install
```

Use in server:

```javascript
// app/server/src/routes.js
import { formatYear } from "@noveltracker/shared/utils";

app.get("/api/novels/:id", async (req, res) => {
  const novel = await db.query("SELECT * FROM novels WHERE id = $1", [req.params.id]);
  res.json({
    ...novel,
    yearFormatted: formatYear(novel.year_published),
  });
});
```

Use in client:

```javascript
// app/client/src/NovelCard.jsx
import { formatYear } from "@noveltracker/shared/utils";

export function NovelCard({ novel }) {
  return <div>{formatYear(novel.yearPublished)}</div>;
}
```

### Monorepo Best Practices

#### 1. Shared Dependencies in Root

```json
// Root package.json
{
  "devDependencies": {
    "eslint": "^8.0.0", // Shared linter
    "prettier": "^3.0.0", // Shared formatter
    "vitest": "^1.0.0" // Shared test runner
  }
}
```

All workspaces can use ESLint without installing separately.

#### 2. Consistent Scripts Across Workspaces

```json
// Every workspace should have:
{
  "scripts": {
    "dev": "...",
    "build": "...",
    "test": "...",
    "lint": "eslint ."
  }
}
```

Then run across all:

```bash
npm run lint --workspaces
npm run test --workspaces
npm run build --workspaces
```

#### 3. Use Workspace Protocols for Internal Deps

```json
// app/client/package.json
{
  "dependencies": {
    "@noveltracker/shared": "workspace:*"
  }
}
```

`workspace:*` means "use the local version, don't fetch from npm."

#### 4. Single Lockfile (package-lock.json)

- Keep one `package-lock.json` at the root
- **Never** create `package-lock.json` inside workspaces
- This ensures consistent dependency versions

#### 5. Run Parallel with `npm-run-all`

```bash
npm install --save-dev npm-run-all

# Root package.json
{
  "scripts": {
    "dev": "npm-run-all --parallel dev:server dev:client",
    "dev:server": "npm --workspace app/server run dev",
    "dev:client": "npm --workspace app/client run dev"
  }
}

# Start both server + client with one command:
npm run dev
```

### Monorepo + Microservices (You Can Have Both!)

**Monorepo ≠ Monolith**

You can have:

- **Monorepo + Monolith** (NovelTracker today: one repo, one app)
- **Monorepo + Microservices** (Google, Uber: one repo, many services)
- **Polyrepo + Microservices** (Amazon: separate repos per service)

**Example: Monorepo with Microservices**

```
NovelTracker-Monorepo/
├── package.json              (workspace root)
├── services/
│   ├── auth-service/         (microservice 1)
│   │   ├── package.json
│   │   └── src/
│   ├── novel-service/        (microservice 2)
│   │   ├── package.json
│   │   └── src/
│   ├── search-service/       (microservice 3)
│   │   ├── package.json
│   │   └── src/
├── packages/
│   ├── shared-types/         (shared code)
│   │   ├── package.json
│   │   └── src/
│   └── shared-utils/
│       ├── package.json
│       └── src/
├── apps/
│   └── frontend/             (React app)
│       ├── package.json
│       └── src/
```

**Benefits:**

- ✅ Each service is independent (microservice)
- ✅ But all share code easily (monorepo)
- ✅ One CI/CD pipeline can test all services
- ✅ Atomic commits across services

**Example: Shared code**

```javascript
// packages/shared-types/src/novel.js
export const NovelSchema = z.object({
  author: z.string(),
  title: z.string(),
  year: z.number().min(1000).max(9999),
});

// services/novel-service/src/routes.js
import { NovelSchema } from "@noveltracker/shared-types";

app.post("/novels", (req, res) => {
  const novel = NovelSchema.parse(req.body); // Validation
  // ...
});

// apps/frontend/src/api.js
import { NovelSchema } from "@noveltracker/shared-types";

export function createNovel(data) {
  NovelSchema.parse(data); // Same validation on client
  return fetch("/api/novels", { body: JSON.stringify(data) });
}
```

**Google's monorepo:**

- 2 billion lines of code
- 9 million source files
- 35,000 commits/day
- 25,000 engineers
- One repo, thousands of microservices

### Advanced Monorepo Tools

#### Turborepo — Smart Caching

**Problem:**

```bash
npm run build --workspaces  # Rebuilds ALL packages every time
# Even if only one package changed
```

**Solution: Turborepo**

```bash
npm install turbo --save-dev

# turbo.json
{
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["build"]
    }
  }
}

# Run builds (only rebuilds changed packages)
npx turbo run build

# Second run: instant (cached)
npx turbo run build
```

**Benefits:**

- ✅ Caches build outputs
- ✅ Only rebuilds what changed
- ✅ Parallel execution (10x faster)
- ✅ Remote caching (share cache across team)

#### Nx — Enterprise Monorepo Toolkit

**Features:**

- Dependency graph visualization
- Code generators (create new service from template)
- Affected commands (only test what changed)
- Distributed caching
- Cloud integration

**Example:**

```bash
# Install Nx
npx create-nx-workspace@latest noveltracker-nx

# Generate a new service
nx generate @nx/node:application auth-service

# Run only tests affected by changes
nx affected:test

# Visualize dependency graph
nx graph
```

**When to use:**

- Large team (>10 developers)
- Many packages (>20)
- Complex build dependencies

**When NOT to use:**

- Small projects (like NovelTracker)
- Simple workspace (3-5 packages)

### Monorepo CI/CD

#### GitHub Actions Example

```yaml
# .github/workflows/ci.yml
name: CI

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: "20"
          cache: "npm"

      # Install all workspaces
      - run: npm install

      # Lint all workspaces
      - run: npm run lint --workspaces --if-present

      # Test all workspaces
      - run: npm run test --workspaces --if-present

      # Build all workspaces
      - run: npm run build --workspaces --if-present

  # Deploy each workspace separately
  deploy-server:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v3
      - run: npm install
      - run: npm run build --workspace app/server
      - run: docker build -t server ./app/server
      - run: docker push server

  deploy-client:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v3
      - run: npm install
      - run: npm run build --workspace app/client
      - run: docker build -t client ./app/client
      - run: docker push client
```

#### Optimize: Only Build What Changed

Use Turborepo or custom logic:

```yaml
- name: Get changed files
  id: changed-files
  uses: tj-actions/changed-files@v40

- name: Build server if changed
  if: contains(steps.changed-files.outputs.all_changed_files, 'app/server')
  run: npm run build --workspace app/server

- name: Build client if changed
  if: contains(steps.changed-files.outputs.all_changed_files, 'app/client')
  run: npm run build --workspace app/client
```

### When to Use a Monorepo

**Use a monorepo when:**

- ✅ Related projects (frontend + backend + tests for one product)
- ✅ Frequent code sharing (shared types, utils, components)
- ✅ Coordinated releases (all packages versioned together)
- ✅ Single team (everyone has access to all code)
- ✅ Atomic changes (one PR can update server + client)

**Use separate repos (polyrepo) when:**

- ❌ Unrelated projects (e.g., NovelTracker + WeatherApp)
- ❌ Different teams with separate ownership
- ❌ Different release cycles (backend every day, mobile once a month)
- ❌ Access control needed (backend team can't see mobile code)
- ❌ Very large scale with no shared code

**NovelTracker uses monorepo because:**

- ✅ Server + client + tests are tightly coupled
- ✅ Shared types (Genre enum, Novel schema)
- ✅ Single product, single team
- ✅ Small enough to manage

### Self-Check Questions

1. **What is a monorepo?**
   - Answer: One repository containing multiple projects/packages (e.g., server, client, tests)

2. **What is the difference between a monorepo and a monolith?**
   - Answer: Monorepo is about repository structure (one repo); monolith is about application architecture (one app). You can have a monorepo with microservices.

3. **What are npm workspaces?**
   - Answer: Built-in npm feature for managing multiple packages in one repo with shared dependencies

4. **What is the benefit of a shared node_modules/ folder?**
   - Answer: Saves disk space (no duplicate dependencies) and ensures consistent versions across packages

5. **How do you run a script in a specific workspace?**
   - Answer: `npm --workspace app/server run dev` or define shortcuts in root package.json

6. **Can workspaces depend on each other?**
   - Answer: Yes, using internal dependencies like `"@noveltracker/shared": "workspace:*"`

7. **When would you use Turborepo or Nx?**
   - Answer: Large monorepos with many packages that need build caching and parallel execution

8. **Is NovelTracker a monorepo or polyrepo?**
   - Answer: Monorepo (one repo with three workspaces: server, client, tests)

---

**You now understand monorepo architecture!** This is how modern projects organize multiple packages while keeping them coordinated.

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

**Current stage and next command:** See [STATUS.md](STATUS.md). The steps below explain the testing and implementation stages; don't rerun a completed stage just to follow this walkthrough.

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

When the merged changes are ready to release, follow
[Semantic Versioning](#semantic-versioning-semver) to choose a version and tag
the release commit.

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

### Load Testing with Grafana k6

#### What is Load Testing?

**Load testing** = simulating many users accessing your app to see how it performs under pressure.

**Questions load testing answers:**

- Can your app handle 100 users? 1,000? 10,000?
- What is the response time under load?
- At what point does it start failing?
- Where are the bottlenecks (database, API, frontend)?

**Types of load tests:**

| Type            | Description                    | Example                                    |
| --------------- | ------------------------------ | ------------------------------------------ |
| **Load Test**   | Constant load over time        | 100 users for 10 minutes                   |
| **Stress Test** | Increase load until it breaks  | Ramp from 0 to 10,000 users                |
| **Spike Test**  | Sudden traffic surge           | 10 users → 1,000 users instantly           |
| **Soak Test**   | Long duration at moderate load | 500 users for 24 hours (find memory leaks) |

#### What is Grafana k6?

**k6** is a modern load testing tool written in Go, using JavaScript for test scripts.

**Why k6 (not Apache JMeter or Locust):**

| Feature                | **k6**           | Apache JMeter     | Locust          |
| ---------------------- | ---------------- | ----------------- | --------------- |
| **Language**           | JavaScript       | Java/GUI          | Python          |
| **CLI-first**          | ✅ Yes           | ❌ GUI-first      | ✅ Yes          |
| **Developer-friendly** | ✅ Code-based    | ⚠️ XML config     | ✅ Code-based   |
| **CI/CD ready**        | ✅ Built-in      | ⚠️ Plugins needed | ✅ Yes          |
| **Metrics**            | Rich built-in    | Basic             | Basic           |
| **Cloud integration**  | ✅ Grafana Cloud | ❌ No             | ❌ No           |
| **Resource usage**     | Low (Go)         | High (Java)       | Medium (Python) |

**NovelTracker uses k6** for load testing the API.

#### k6 Test Structure

**A basic k6 test:**

```javascript
// load-test.js
import http from "k6/http";
import { check, sleep } from "k6";

// Test configuration
export const options = {
  vus: 10, // Virtual users (concurrent)
  duration: "30s", // Test duration
};

// The test scenario
export default function () {
  // Make a request
  const res = http.get("http://localhost:3000/api/novels");

  // Verify response
  check(res, {
    "status is 200": (r) => r.status === 200,
    "response time < 500ms": (r) => r.timings.duration < 500,
  });

  // Wait 1 second between iterations
  sleep(1);
}
```

**Run it:**

```bash
k6 run load-test.js

# Output:
#   execution: local
#      script: load-test.js
#      output: -
#
#   scenarios: (100.00%) 1 scenario, 10 max VUs, 1m0s max duration
#     * default: 10 looping VUs for 30s (gracefulStop: 30s)
#
#      ✓ status is 200
#      ✓ response time < 500ms
#
#      checks.........................: 100.00% ✓ 300       ✗ 0
#      data_received..................: 1.5 MB  50 kB/s
#      data_sent......................: 30 kB   1.0 kB/s
#      http_req_duration..............: avg=85ms   min=50ms  max=200ms
#      http_reqs......................: 300     10/s
#      vus............................: 10      min=10     max=10
```

#### k6 Load Patterns

**1. Constant Load**

```javascript
export const options = {
  vus: 50,
  duration: "5m",
};
```

**2. Ramping (Gradual Increase)**

```javascript
export const options = {
  stages: [
    { duration: "2m", target: 10 }, // Ramp up to 10 users
    { duration: "5m", target: 10 }, // Stay at 10 users
    { duration: "2m", target: 50 }, // Ramp up to 50 users
    { duration: "5m", target: 50 }, // Stay at 50 users
    { duration: "2m", target: 0 }, // Ramp down to 0
  ],
};
```

**3. Spike Test**

```javascript
export const options = {
  stages: [
    { duration: "30s", target: 10 }, // Normal load
    { duration: "10s", target: 500 }, // Spike!
    { duration: "30s", target: 500 }, // Sustain spike
    { duration: "10s", target: 10 }, // Back to normal
  ],
};
```

**4. Stress Test (Break Point)**

```javascript
export const options = {
  stages: [
    { duration: "2m", target: 100 },
    { duration: "5m", target: 100 },
    { duration: "2m", target: 200 },
    { duration: "5m", target: 200 },
    { duration: "2m", target: 300 },
    { duration: "5m", target: 300 }, // Keep increasing until it breaks
    { duration: "10m", target: 0 },
  ],
};
```

#### Hands-On: Load Test NovelTracker API

**Step 1: Install k6**

```bash
# macOS
brew install k6

# Linux
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6

# Or download from https://k6.io/docs/get-started/installation/

# Verify
k6 version
```

**Step 2: Create a Simple Load Test**

```bash
mkdir -p app/tests/load
cd app/tests/load
```

Create: `app/tests/load/basic.js`

```javascript
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 10,
  duration: "30s",
};

export default function () {
  const res = http.get("http://localhost:3000/api/health");

  check(res, {
    "status is 200": (r) => r.status === 200,
    "response time < 200ms": (r) => r.timings.duration < 200,
  });

  sleep(1);
}
```

**Step 3: Run the Load Test**

```bash
# Start your server first
npm run dev:server

# In another terminal, run k6
k6 run app/tests/load/basic.js
```

**Step 4: Create a Realistic Test (Create Novel)**

Create: `app/tests/load/create-novel.js`

```javascript
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "30s", target: 10 }, // Ramp up
    { duration: "1m", target: 10 }, // Stay at 10
    { duration: "30s", target: 0 }, // Ramp down
  ],
  thresholds: {
    http_req_duration: ["p(95)<500"], // 95% of requests must be < 500ms
    http_req_failed: ["rate<0.01"], // Error rate must be < 1%
  },
};

export default function () {
  const novel = {
    author: `Test Author ${__VU}-${__ITER}`,
    polishTitle: `Test Novel ${__VU}-${__ITER}`,
    originalTitle: `Test Novel ${__VU}-${__ITER}`,
    yearPublished: 2024,
    genres: ["Fiction", "Drama"],
  };

  const res = http.post("http://localhost:3000/api/novels", JSON.stringify(novel), {
    headers: { "Content-Type": "application/json" },
  });

  check(res, {
    "status is 201": (r) => r.status === 201,
    "has id": (r) => r.json("id") !== undefined,
    "response time < 500ms": (r) => r.timings.duration < 500,
  });

  sleep(1);
}
```

**Variables:**

- `__VU` = Virtual User ID (1, 2, 3, ...)
- `__ITER` = Iteration number (0, 1, 2, ...)

**Step 5: Run with Thresholds**

```bash
k6 run app/tests/load/create-novel.js

# If thresholds fail, k6 exits with code 1 (CI/CD can catch this)
```

**Output:**

```
     ✓ status is 201
     ✓ has id
     ✓ response time < 500ms

     checks.........................: 100.00% ✓ 600       ✗ 0
     data_received..................: 300 kB  5.0 kB/s
     data_sent......................: 180 kB  3.0 kB/s
     http_req_duration..............: avg=120ms  min=80ms  max=450ms  p(95)=380ms
       { expected_response:true }...: avg=120ms  min=80ms  max=450ms  p(95)=380ms
     http_req_failed................: 0.00%   ✓ 0         ✗ 600
     http_reqs......................: 600     10/s
     vus............................: 10      min=0       max=10
     vus_max........................: 10      min=10      max=10

✓ All thresholds passed
```

#### Advanced k6 Features

**1. Groups (Organize Tests)**

```javascript
import { group } from 'k6';

export default function () {
  group('User Flow', () => {
    group('Login', () => {
      const res = http.post('http://localhost:3000/api/login', { email: 'test@example.com', password: 'pass' });
      check(res, { 'login successful': (r) => r.status === 200 });
    });

    group('Create Novel', () => {
      const res = http.post('http://localhost:3000/api/novels', { ... });
      check(res, { 'novel created': (r) => r.status === 201 });
    });
  });
}
```

**2. Scenarios (Multiple Scenarios in One Test)**

```javascript
export const options = {
  scenarios: {
    read_heavy: {
      executor: 'constant-vus',
      vus: 50,
      duration: '5m',
      exec: 'readNovels',
    },
    write_heavy: {
      executor: 'constant-vus',
      vus: 10,
      duration: '5m',
      exec: 'createNovels',
    },
  },
};

export function readNovels() {
  http.get('http://localhost:3000/api/novels');
  sleep(1);
}

export function createNovels() {
  http.post('http://localhost:3000/api/novels', { ... });
  sleep(5);
}
```

**3. Custom Metrics**

```javascript
import { Trend, Counter } from 'k6/metrics';

const novelCreationTime = new Trend('novel_creation_time');
const novelErrors = new Counter('novel_errors');

export default function () {
  const start = new Date();
  const res = http.post('http://localhost:3000/api/novels', { ... });
  const duration = new Date() - start;

  novelCreationTime.add(duration);

  if (res.status !== 201) {
    novelErrors.add(1);
  }
}
```

**4. Data Parameterization (Read from File)**

```javascript
import { SharedArray } from "k6/data";
import papaparse from "https://jslib.k6.io/papaparse/5.1.1/index.js";

const novels = new SharedArray("novels", function () {
  return papaparse.parse(open("./novels.csv"), { header: true }).data;
});

export default function () {
  const novel = novels[__ITER % novels.length];
  http.post("http://localhost:3000/api/novels", JSON.stringify(novel), {
    headers: { "Content-Type": "application/json" },
  });
}
```

**novels.csv:**

```csv
author,polishTitle,originalTitle,yearPublished,genres
Stanisław Lem,Solaris,Solaris,1961,"Science Fiction,Philosophy"
Olga Tokarczuk,Prowadź,Drive Your Plow,2009,"Mystery,Drama"
```

#### k6 Output Formats

**1. Terminal (default)**

```bash
k6 run script.js
```

**2. JSON (for custom processing)**

```bash
k6 run --out json=results.json script.js

# results.json contains detailed metrics
```

**3. InfluxDB + Grafana (real-time dashboards)**

```bash
# Start InfluxDB
docker run -d -p 8086:8086 influxdb:1.8

# Run k6 with InfluxDB output
k6 run --out influxdb=http://localhost:8086/k6 script.js

# Visualize in Grafana
```

**4. Grafana Cloud k6 (SaaS)**

```bash
k6 login cloud --token YOUR_TOKEN
k6 cloud script.js

# View results at https://app.k6.io
```

#### k6 in CI/CD

**GitHub Actions Example:**

```yaml
# .github/workflows/load-test.yml
name: Load Test

on:
  push:
    branches: [main, develop]

jobs:
  load-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Setup k6
        run: |
          sudo gpg -k
          sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
          echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
          sudo apt-get update
          sudo apt-get install k6

      - name: Start server
        run: |
          npm install
          npm run dev:server &
          sleep 5

      - name: Run load test
        run: k6 run app/tests/load/create-novel.js

      - name: Upload results
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: k6-results
          path: results.json
```

#### Best Practices

**1. Start small, increase gradually**

```javascript
// Don't start with:
export const options = { vus: 10000, duration: "1h" };

// Start with:
export const options = { vus: 10, duration: "30s" };

// Then increase when you know it works
```

**2. Use realistic data**

```javascript
// ❌ BAD (same data for every request)
const novel = { author: "Test", title: "Test" };

// ✅ GOOD (unique data)
const novel = {
  author: `Author ${__VU}-${__ITER}`,
  title: `Novel ${Date.now()}-${__VU}`,
};
```

**3. Set thresholds to catch regressions**

```javascript
export const options = {
  thresholds: {
    http_req_duration: ["p(95)<500", "p(99)<1000"], // 95th %ile < 500ms, 99th < 1s
    http_req_failed: ["rate<0.01"], // < 1% errors
    checks: ["rate>0.99"], // > 99% checks pass
  },
};
```

**4. Monitor server resources during tests**

```bash
# Terminal 1: Run k6
k6 run script.js

# Terminal 2: Watch server CPU/memory
docker stats  # If using Docker

# Or
htop
```

**5. Clean up test data**

```bash
# After load test, truncate test data
psql noveltracker_dev -c "DELETE FROM novels WHERE author LIKE 'Test Author%';"
```

#### Interpreting Results

**Key metrics:**

| Metric                | What it means       | Good value        |
| --------------------- | ------------------- | ----------------- |
| **http_req_duration** | Response time       | p(95) < 500ms     |
| **http_req_failed**   | Error rate          | < 1%              |
| **http_reqs**         | Throughput          | Depends on target |
| **vus**               | Concurrent users    | As configured     |
| **checks**            | Assertion pass rate | > 99%             |

**Example analysis:**

```
http_req_duration..............: avg=120ms  min=50ms  max=2.5s  p(95)=450ms
```

**Interpretation:**

- Average response time: 120ms ✅ Good
- Min: 50ms ✅ Fast path exists
- Max: 2.5s ⚠️ Some requests are very slow (investigate!)
- p(95): 450ms ✅ 95% of requests are under 450ms

**When p(95) > threshold:**

- Database queries might be slow
- Server might be CPU-bound
- Network latency
- Not enough resources

**When http_req_failed > 1%:**

- Server errors (500)
- Database connection pool exhausted
- Out of memory
- Incorrect test script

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

### How Software Versioning Works

Git keeps a history of your work. **Release versioning** gives one snapshot in
that history a name that users can refer to. For example, three commits that add
a form, connect it to an API, and add tests can all ship together as `0.2.0`.
You don't need a new app version after every commit or a guide-only edit.

| Piece | What it identifies | Example |
| --- | --- | --- |
| Git commit | The exact source snapshot | `a3f5e9c` |
| Release version | The name users see for that release | `0.2.0` in `package.json` |
| Git tag | The named marker that points to the release commit | `v0.2.0` points to `a3f5e9c` |
| Build artifact | What you can actually install or run | A Docker image labeled `noveltracker-server:0.2.0` |

Start by deciding **what you release**. A web app can have one version for the
whole product even if the frontend and backend live in separate packages.
Components that ship independently can have their own versions.

#### From change to release

1. **Choose a version.** Review what's changed since the last release. SemVer
   communicates compatibility. Other schemes communicate something different:
   a calendar version like `2026.12` can mean a December 2026 release, while a
   build number like `42` just tells you the build's place in a sequence.
2. **Record it.** Update the app's version metadata if it has a version file,
   and commit that change. Some projects use the Git tag as the source of the
   version instead. Either way, the version on the delivered build should agree
   with the one in the release notes.
3. **Verify and tag it.** Test the version you're releasing and use a Git tag to
   mark the exact commit. Build from that commit so you know which code produced
   the package, installer, or Docker image.
4. **Deliver it.** Publish the package or deploy the app, and write release
   notes that tell users what changed. If you fix a problem after publishing,
   release a new version rather than replacing the old one under the same label.

You can do this manually with your project's version file and `git tag`. A
package tool like npm can handle the version update, commit, and tag. A CI tool
like Jenkins can then test, build, and publish from the tag if configured to
do so. Changing a number or pushing a tag by itself doesn't update a running app.

### Semantic Versioning (SemVer)

#### Choose the next version

[SemVer](https://semver.org/) uses `MAJOR.MINOR.PATCH`. Once you have a stable
public contract (such as the fields your API accepts), choose the highest bump
needed by any change since the last release:

| Bump | When to use it | NovelTracker example | From `1.2.3` |
| --- | --- | --- | --- |
| Patch | Backward-compatible bug fix | Fix the form rejecting `1000`, an already valid publication year | `1.2.4` |
| Minor | Backward-compatible feature or deprecation | Add a novel list without changing how novels are created | `1.3.0` |
| Major | Breaking change | Rename the required `titlePl` field in `POST /api/novels` without accepting the old name | `2.0.0` |

A minor bump resets the patch number to zero. A major bump resets both minor
and patch to zero. A pre-release like `1.0.0-rc.1` comes before `1.0.0`.

**Before `1.0.0`:** SemVer treats `0.x` as initial development with no stability
guarantee. Starting from the NovelTracker scaffold's `0.1.0`, a good convention
is `0.1.1` for a bug fix and `0.2.0` for releasing novel creation once it works
and the tests pass. If you break compatibility while on `0.x`, bump the minor
version and call out what users need to change in the release notes. Choose
`1.0.0` when you're ready to support a stable contract.

#### Cut a release from the repository root

For a single NovelTracker release number, use the `version` in the root
`package.json`. This workflow also updates the root version recorded in
`package-lock.json`. The server, client, and test workspace versions stay as they
are; they are not published separately.

1. Merge the changes, run `npm run test:api` and `npm run test:e2e` with the
   [local setup](README.md#how-to-run-locally), and make sure the working tree
   is clean. Check the current version and existing release tags:

   ```bash
   git status --short
   npm pkg get version
   git tag --list 'v*'
   ```

2. Pick **one** of `npm version patch`, `npm version minor`, or
   `npm version major`. For a release from `0.1.0` to `0.2.0`, run:

   ```bash
   npm version minor
   git show --no-patch v0.2.0
   ```

   By default, npm updates the version files, commits them, and tags that
   commit. The `v` is a Git tag prefix; the version in `package.json` is `0.2.0`.

3. If the release commit is on `main` and you're ready to publish to `origin`,
   push the branch and the specific tag:

   ```bash
   git push origin main
   git push origin v0.2.0
   ```

   Don't move a published tag to fix a release. Make the fix and give it a new
   version.

**If version bumps go through a pull request:** Use
`npm version minor --no-git-tag-version` instead of the default command in
step 2. Review and commit `package.json` and `package-lock.json` on your branch.
After merging, update your local `main` and tag the exact release commit with
`git tag -a v0.2.0 -m "NovelTracker 0.2.0" <release-commit>`, replacing
`<release-commit>` with its Git hash, then push the tag.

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

### GitHub Actions — Modern CI/CD Alternative

#### What is GitHub Actions?

**GitHub Actions** is a CI/CD platform built into GitHub (like Jenkins, but integrated).

**GitHub Actions vs Jenkins:**

| Feature           | **GitHub Actions**                           | **Jenkins**                      |
| ----------------- | -------------------------------------------- | -------------------------------- |
| **Hosting**       | GitHub-hosted (free runners)                 | Self-hosted (you manage servers) |
| **Configuration** | YAML files in repo                           | Jenkinsfile or UI config         |
| **Setup**         | Zero setup (built into GitHub)               | Install, configure, maintain     |
| **Marketplace**   | 10,000+ pre-built actions                    | Plugins (quality varies)         |
| **Free tier**     | 2,000 minutes/month (public repos unlimited) | Only hosting costs               |
| **Integration**   | Native GitHub (PRs, issues)                  | Requires webhooks                |
| **Best for**      | GitHub projects, quick setup                 | Complex pipelines, self-hosted   |

**When to use GitHub Actions:**

- ✅ Your code is on GitHub
- ✅ Want zero infrastructure management
- ✅ Need quick CI/CD setup
- ✅ Small to medium projects

**When to use Jenkins:**

- ✅ Already have Jenkins infrastructure
- ✅ Need full control over build environment
- ✅ Complex, custom workflows
- ✅ GitLab, Bitbucket, or self-hosted Git

#### GitHub Actions Concepts

**Workflow** = automated process (like Jenkinsfile)

```
.github/workflows/ci.yml
```

**Job** = group of steps that run on the same runner

**Step** = individual task (run command, use action)

**Runner** = server that executes jobs (GitHub-hosted or self-hosted)

**Action** = reusable step (like a function)

**Trigger** = event that starts workflow (push, PR, schedule, manual)

#### Hands-On: CI/CD for NovelTracker

**Step 1: Create Workflow File**

```bash
mkdir -p .github/workflows
```

Create: `.github/workflows/ci.yml`

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest

    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_DB: noveltracker_test
          POSTGRES_USER: test
          POSTGRES_PASSWORD: test
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "20"
          cache: "npm"

      - name: Install dependencies
        run: npm ci

      - name: Run linter
        run: npm run lint --if-present

      - name: Run migrations
        run: npm run migrate:test
        env:
          DATABASE_URL: postgresql://test:test@localhost:5432/noveltracker_test

      - name: Run unit tests
        run: npm test
        env:
          DATABASE_URL: postgresql://test:test@localhost:5432/noveltracker_test

      - name: Run E2E tests
        run: npm run test:e2e
        env:
          DATABASE_URL: postgresql://test:test@localhost:5432/noveltracker_test

      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: test-results
          path: test-results/

  build:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Build server
        run: npm run build --workspace app/server

      - name: Build client
        run: npm run build --workspace app/client

      - name: Upload build artifacts
        uses: actions/upload-artifact@v4
        with:
          name: build
          path: |
            app/server/dist
            app/client/dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'

    steps:
      - uses: actions/checkout@v4

      - name: Download build artifacts
        uses: actions/download-artifact@v4
        with:
          name: build

      - name: Deploy to production
        run: |
          echo "Deploying to production..."
          # Your deploy script here
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.AWS_ACCESS_KEY_ID }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
```

**Step 2: Commit and Push**

```bash
git add .github/workflows/ci.yml
git commit -m "Add GitHub Actions CI/CD"
git push
```

**Step 3: Check Workflow**

Go to GitHub → Your repo → Actions tab → See workflow running!

#### Workflow Triggers

**1. Push to branch**

```yaml
on:
  push:
    branches:
      - main
      - develop
      - "feature/*" # Any feature branch
```

**2. Pull request**

```yaml
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened]
```

**3. Schedule (cron)**

```yaml
on:
  schedule:
    - cron: "0 2 * * *" # Daily at 2 AM UTC
```

**4. Manual trigger**

```yaml
on:
  workflow_dispatch:
    inputs:
      environment:
        description: "Environment to deploy to"
        required: true
        type: choice
        options:
          - staging
          - production
```

**5. Multiple triggers**

```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch:
```

#### Reusable Actions from Marketplace

**Popular actions:**

```yaml
# Checkout code
- uses: actions/checkout@v4

# Setup Node.js
- uses: actions/setup-node@v4
  with:
    node-version: "20"
    cache: "npm"

# Setup Docker Buildx
- uses: docker/setup-buildx-action@v3

# Login to Docker Hub
- uses: docker/login-action@v3
  with:
    username: ${{ secrets.DOCKER_USERNAME }}
    password: ${{ secrets.DOCKER_PASSWORD }}

# Build and push Docker image
- uses: docker/build-push-action@v5
  with:
    context: .
    push: true
    tags: noveltracker/server:latest

# Deploy to AWS
- uses: aws-actions/configure-aws-credentials@v4
  with:
    aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
    aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
    aws-region: us-east-1

# Upload to S3
- run: aws s3 sync dist/ s3://noveltracker-frontend/

# Slack notification
- uses: slackapi/slack-github-action@v1
  with:
    webhook-url: ${{ secrets.SLACK_WEBHOOK }}
    payload: |
      {
        "text": "Deployment successful! 🚀"
      }
```

#### Secrets Management

**Step 1: Add secrets in GitHub**

Go to: Repo → Settings → Secrets and variables → Actions → New repository secret

Add:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `DATABASE_URL`
- `JWT_SECRET`

**Step 2: Use in workflow**

```yaml
env:
  DATABASE_URL: ${{ secrets.DATABASE_URL }}
  JWT_SECRET: ${{ secrets.JWT_SECRET }}
```

**Never commit secrets to repo!**

#### Matrix Builds (Test Multiple Versions)

```yaml
jobs:
  test:
    runs-on: ubuntu-latest

    strategy:
      matrix:
        node-version: [18, 20, 22]
        postgres-version: [14, 15, 16]

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js ${{ matrix.node-version }}
        uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}

      - name: Setup PostgreSQL ${{ matrix.postgres-version }}
        uses: ikalnytskyi/action-setup-postgres@v5
        with:
          postgres-version: ${{ matrix.postgres-version }}

      - run: npm test
```

**Result:** Runs 9 jobs (3 Node versions × 3 Postgres versions).

#### Caching Dependencies

**Without caching:**

```yaml
- run: npm install # Downloads 500 MB every time (2-3 minutes)
```

**With caching:**

```yaml
- name: Setup Node.js
  uses: actions/setup-node@v4
  with:
    node-version: "20"
    cache: "npm" # Caches node_modules

- run: npm ci # Uses cache (10 seconds instead of 3 minutes)
```

**Custom caching:**

```yaml
- name: Cache dependencies
  uses: actions/cache@v4
  with:
    path: |
      node_modules
      ~/.npm
    key: ${{ runner.os }}-node-${{ hashFiles('**/package-lock.json') }}
    restore-keys: |
      ${{ runner.os }}-node-
```

#### Conditional Steps

```yaml
- name: Deploy to staging
  if: github.ref == 'refs/heads/develop'
  run: ./deploy-staging.sh

- name: Deploy to production
  if: github.ref == 'refs/heads/main'
  run: ./deploy-production.sh

- name: Comment on PR
  if: github.event_name == 'pull_request'
  uses: actions/github-script@v7
  with:
    script: |
      github.rest.issues.createComment({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        body: '✅ Tests passed!'
      })
```

#### Self-Hosted Runners

**When to use:**

- Need custom software/hardware
- Need faster builds (more CPU/RAM)
- Need access to internal network
- Want to reduce GitHub Actions costs

**Setup:**

1. Go to: Repo → Settings → Actions → Runners → New self-hosted runner
2. Follow instructions to install runner on your server
3. Use in workflow:

```yaml
jobs:
  build:
    runs-on: self-hosted # Instead of ubuntu-latest
```

#### Workflow Status Badge

Add to README.md:

```markdown
![CI](https://github.com/username/noveltracker/actions/workflows/ci.yml/badge.svg)
```

Shows: [![CI](https://img.shields.io/badge/build-passing-brightgreen)]

#### Best Practices

**1. Use specific action versions**

```yaml
# ❌ BAD (always latest, can break)
- uses: actions/checkout@main

# ✅ GOOD (pinned version)
- uses: actions/checkout@v4
```

**2. Fail fast with continue-on-error**

```yaml
jobs:
  test:
    strategy:
      fail-fast: false # Don't cancel other jobs if one fails
      matrix:
        node-version: [18, 20, 22]
```

**3. Use artifacts for build outputs**

```yaml
- name: Upload build
  uses: actions/upload-artifact@v4
  with:
    name: build
    path: dist/
    retention-days: 7 # Auto-delete after 7 days
```

**4. Separate test and deploy jobs**

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    steps: [...]

  deploy:
    needs: test # Only runs if test passes
    runs-on: ubuntu-latest
    steps: [...]
```

**5. Secure secrets**

```yaml
# ❌ BAD (logs secret)
- run: echo "Secret is ${{ secrets.API_KEY }}"

# ✅ GOOD (masked in logs)
- run: curl -H "Authorization: Bearer ${{ secrets.API_KEY }}" ...
```

#### GitHub Actions Pricing

**Free tier:**

- **Public repos:** Unlimited minutes
- **Private repos:** 2,000 minutes/month

**Paid (after free tier):**

- Linux: $0.008/minute
- Windows: $0.016/minute
- macOS: $0.08/minute

**Example: NovelTracker (private repo)**

```
20 commits/day × 5 min/build × 30 days = 3,000 minutes/month
Cost: (3,000 - 2,000) × $0.008 = $8/month
```

**Save minutes:**

- Use caching (reduces build time 2-3x)
- Use self-hosted runners (free)
- Only run on main/develop branches

#### Comparison: Jenkins vs GitHub Actions

**NovelTracker CI/CD:**

**Jenkins:**

```groovy
// Jenkinsfile
pipeline {
  agent any
  stages {
    stage('Test') {
      steps {
        sh 'npm install'
        sh 'npm test'
      }
    }
    stage('Deploy') {
      when { branch 'main' }
      steps {
        sh './deploy.sh'
      }
    }
  }
}
```

**GitHub Actions:**

```yaml
# .github/workflows/ci.yml
name: CI
on:
  push:
    branches: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm install
      - run: npm test
  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - run: ./deploy.sh
```

**Both work! Choose based on:**

- Already on GitHub? → GitHub Actions
- Complex pipelines? → Jenkins
- Zero maintenance? → GitHub Actions
- Need full control? → Jenkins

---

## Phase 7B: Environment Management — Dev, Test, Staging, Production

---

### Core Concepts

#### What are Environments?

**Environment** = a separate instance of your application with its own:

- Server/infrastructure
- Database
- Configuration
- Purpose

**The Four Standard Environments:**

| Environment     | Purpose                    | Who Uses It           | Data           | Uptime     |
| --------------- | -------------------------- | --------------------- | -------------- | ---------- |
| **Local (Dev)** | Development on your laptop | Developers            | Fake/sample    | Down often |
| **Test (QA)**   | Automated testing          | CI/CD pipeline        | Test fixtures  | Down often |
| **Staging**     | Pre-production validation  | QA team, stakeholders | Prod-like data | High       |
| **Production**  | Real users                 | Everyone              | Real data      | 24/7       |

**Visual:**

```
Developer laptop (local)
    ↓ git push
CI/CD runs tests (test env)
    ↓ passes
Deploy to staging
    ↓ manual approval
Deploy to production (live!)
```

#### Why Multiple Environments?

**Problem without environments:**

```
Developer: "Works on my machine!"
           ↓ deploys directly
Production: 💥 CRASH 💥 (affects real users)
```

**Solution with environments:**

```
Local → Test → Staging → Production
   ↓      ↓        ↓          ↓
  Dev   CI/CD    QA Test   Real Users

Bugs caught in test/staging BEFORE hitting production
```

**Benefits:**

- ✅ **Safety** — test before production
- ✅ **Confidence** — staging mirrors production
- ✅ **Speed** — developers can break local/test without fear
- ✅ **Quality** — catch bugs early (cheaper to fix)

### The Four Environments Explained

#### 1. Local (Development)

**Purpose:** Fast iteration, immediate feedback.

**Setup:**

```bash
# On your laptop:
npm install
npm run migrate
npm run dev:server   # Port 3000
npm run dev:client   # Port 5173

# Database: local PostgreSQL
DATABASE_URL=postgresql://localhost:5432/noveltracker_dev
```

**Characteristics:**

- ✅ Fast restarts (hot reload)
- ✅ Detailed error messages
- ✅ No authentication needed
- ✅ Sample/fake data
- ✅ Can break anything
- ⚠️ Not representative of production (different OS, no load balancer, etc.)

**Best practices:**

```bash
# Use Docker Compose for consistency
docker-compose up  # Same Postgres version as prod

# Seed database with realistic data
npm run db:seed

# Use .env.local
DATABASE_URL=postgresql://localhost:5432/noveltracker_dev
LOG_LEVEL=debug
```

#### 2. Test (CI/CD Environment)

**Purpose:** Automated testing (unit, integration, e2e).

**Setup:**

```yaml
# Jenkinsfile or GitHub Actions
test:
  - Install dependencies
  - Spin up test database
  - Run migrations
  - Run tests
  - Tear down
```

**Characteristics:**

- ✅ Ephemeral (created for each test run, then destroyed)
- ✅ Isolated (each test run gets fresh DB)
- ✅ Fast (parallel test execution)
- ⚠️ No persistent data

**Example: GitHub Actions**

```yaml
# .github/workflows/test.yml
name: Test
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest

    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_DB: noveltracker_test
          POSTGRES_USER: test
          POSTGRES_PASSWORD: test
        ports:
          - 5432:5432

    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: "20"

      - run: npm install
      - run: npm run migrate
        env:
          DATABASE_URL: postgresql://test:test@localhost:5432/noveltracker_test

      - run: npm test
      - run: npm run test:e2e
```

**Best practices:**

```bash
# Use in-memory DB for speed (if possible)
DATABASE_URL=postgresql://localhost:5432/noveltracker_test_${CI_JOB_ID}

# Parallel tests with separate DBs
npm run test -- --maxWorkers=4

# Clean up after tests
afterAll(async () => {
  await db.query('TRUNCATE TABLE novels CASCADE');
  await db.end();
});
```

#### 3. Staging (Pre-Production)

**Purpose:** Final validation before production. Mirror of production.

**Setup:**

```
Staging server (AWS EC2 or similar):
- Same infrastructure as prod
- Same Docker images as prod
- Production-like data (anonymized)
- Same database version
```

**Characteristics:**

- ✅ Production-like (same OS, same DB version, same resources)
- ✅ Persistent (not destroyed after tests)
- ✅ Anonymized production data
- ✅ Manual and automated testing
- ⚠️ Not public (internal URL only)

**Configuration:**

```bash
# .env.staging
NODE_ENV=staging
DATABASE_URL=postgresql://staging-db.internal:5432/noveltracker_staging
API_URL=https://staging.noveltracker.com
LOG_LEVEL=info
SENTRY_DSN=https://...  # Separate Sentry project
```

**Deployment:**

```bash
# Jenkinsfile
stage('Deploy to Staging') {
  when {
    branch 'develop'
  }
  steps {
    sh 'docker build -t noveltracker:staging .'
    sh 'docker push noveltracker:staging'
    sh 'ssh staging-server "docker pull noveltracker:staging"'
    sh 'ssh staging-server "docker-compose up -d"'
  }
}
```

**Best practices:**

- ✅ Staging should be **identical** to production (same DB version, same dependencies)
- ✅ Use **anonymized** production data (scrub emails, names)
- ✅ Run **smoke tests** after deployment
- ✅ Require **manual approval** before promoting to prod

**Anonymize production data:**

```sql
-- Copy prod to staging, then anonymize
UPDATE users SET
  email = 'user' || id || '@example.com',
  name = 'Test User ' || id,
  password_hash = 'dummy-hash';
```

#### 4. Production

**Purpose:** Serve real users. Must be reliable, fast, secure.

**Setup:**

```
Production server(s):
- Load balancer
- Multiple instances (high availability)
- Monitoring (Grafana/Prometheus)
- Backups
- Logging
```

**Characteristics:**

- ✅ 24/7 uptime
- ✅ Real user data
- ✅ Automatic scaling
- ✅ Alerting
- ⚠️ Zero tolerance for bugs

**Configuration:**

```bash
# .env.production
NODE_ENV=production
DATABASE_URL=postgresql://prod-db.internal:5432/noveltracker_prod
API_URL=https://api.noveltracker.com
LOG_LEVEL=warn
SENTRY_DSN=https://...  # Production Sentry
SECRET_KEY=<strong-secret>
```

**Deployment (Blue-Green):**

```bash
# Blue-Green deployment
1. Deploy new version to "green" servers (users still on "blue")
2. Run health checks on green
3. Switch load balancer to green
4. Keep blue running for 10 min (rollback if needed)
5. Shut down blue
```

**Best practices:**

- ✅ **Immutable deploys** (never SSH and edit files)
- ✅ **Zero-downtime deploys** (blue-green or rolling)
- ✅ **Automated rollback** if health checks fail
- ✅ **Monitor everything** (error rate, latency, CPU)
- ✅ **Database migrations** run before code deploy

### Environment Configuration Strategy

#### Option 1: Environment Variables (Recommended for NovelTracker)

```bash
# .env.local
DATABASE_URL=postgresql://localhost:5432/noveltracker_dev
API_URL=http://localhost:3000
LOG_LEVEL=debug

# .env.staging
DATABASE_URL=postgresql://staging-db:5432/noveltracker_staging
API_URL=https://staging.noveltracker.com
LOG_LEVEL=info

# .env.production
DATABASE_URL=postgresql://prod-db:5432/noveltracker_prod
API_URL=https://api.noveltracker.com
LOG_LEVEL=warn
```

**Load in app:**

```javascript
// app/server/src/config.js
export const config = {
  database: process.env.DATABASE_URL,
  apiUrl: process.env.API_URL,
  logLevel: process.env.LOG_LEVEL || "info",
  port: process.env.PORT || 3000,
};
```

**Security:**

- ✅ `.env*` files in `.gitignore`
- ✅ Secrets in vault (AWS Secrets Manager, HashiCorp Vault)
- ✅ CI/CD injects secrets at deploy time

#### Option 2: Config Files per Environment

```javascript
// config/local.js
export default {
  database: 'postgresql://localhost:5432/noveltracker_dev',
  apiUrl: 'http://localhost:3000',
};

// config/staging.js
export default {
  database: 'postgresql://staging-db:5432/noveltracker_staging',
  apiUrl: 'https://staging.noveltracker.com',
};

// config/production.js
export default {
  database: process.env.DATABASE_URL,  // Secret from vault
  apiUrl: 'https://api.noveltracker.com',
};

// config/index.js
const env = process.env.NODE_ENV || 'local';
export const config = await import(`./${env}.js`);
```

#### Option 3: Kubernetes ConfigMaps + Secrets

```yaml
# k8s/staging/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: noveltracker-config
data:
  API_URL: "https://staging.noveltracker.com"
  LOG_LEVEL: "info"

---
# k8s/staging/secret.yaml
apiVersion: v1
kind: Secret
metadata:
  name: noveltracker-secrets
type: Opaque
data:
  DATABASE_URL: <base64-encoded>
```

### Deployment Workflow (Promotion)

#### Linear Promotion

```
Local (dev) → git push → Test (CI) → Staging → Production
     ↓                      ↓           ↓          ↓
   Manual              Automated    Manual    Manual Approval
```

**Jenkinsfile Example:**

```groovy
pipeline {
  agent any

  stages {
    stage('Test') {
      steps {
        sh 'npm install'
        sh 'npm test'
      }
    }

    stage('Deploy to Staging') {
      when { branch 'develop' }
      steps {
        sh './deploy.sh staging'
      }
    }

    stage('Approval') {
      when { branch 'main' }
      steps {
        input message: 'Deploy to production?', ok: 'Deploy'
      }
    }

    stage('Deploy to Production') {
      when { branch 'main' }
      steps {
        sh './deploy.sh production'
      }
    }
  }
}
```

#### Git Branch Strategy

**Option A: GitFlow**

```
main (production)
  ↑
develop (staging)
  ↑
feature/add-genres (local)
```

**Workflow:**

1. Create feature branch from `develop`
2. Develop locally
3. Push → CI runs tests
4. Merge to `develop` → auto-deploy to staging
5. Test on staging
6. Merge `develop` to `main` → manual approval → deploy to production

**Option B: Trunk-Based (GitHub Flow)**

```
main (production + staging)
  ↑
feature/add-genres
```

**Workflow:**

1. Create feature branch from `main`
2. Push → CI runs tests
3. Merge to `main` → auto-deploy to staging
4. Manual approval → deploy to production

### Database Per Environment

#### Separate Databases

```
noveltracker_local      (your laptop)
noveltracker_test       (CI/CD, ephemeral)
noveltracker_staging    (staging server)
noveltracker_prod       (production server)
```

**Why separate?**

- ✅ Isolation (can't accidentally break prod)
- ✅ Different data (staging has anonymized prod data)
- ✅ Test migrations safely

#### Migration Strategy

**Step 1: Test locally**

```bash
# Create migration
npm run migration:create add_favourite_to_novels

# Run locally
npm run migrate
```

**Step 2: CI runs migration on test DB**

```yaml
# .github/workflows/test.yml
- run: npm run migrate
  env:
    DATABASE_URL: ${{ secrets.TEST_DATABASE_URL }}
```

**Step 3: Run on staging**

```bash
# Manual or automated
ssh staging-server
cd /app
npm run migrate
```

**Step 4: Run on production (zero-downtime)**

```bash
# Backward-compatible migration
# 1. Add column (nullable)
ALTER TABLE novels ADD COLUMN is_favourite BOOLEAN DEFAULT false;

# 2. Deploy code (uses new column if present, ignores if not)
# 3. Backfill data
UPDATE novels SET is_favourite = false WHERE is_favourite IS NULL;

# 4. Make NOT NULL (optional, later)
ALTER TABLE novels ALTER COLUMN is_favourite SET NOT NULL;
```

### Hands-On: Set Up Multiple Environments for NovelTracker

#### Step 1: Create Environment-Specific .env Files

```bash
cd /path/to/NovelTracker

# Local
cat > app/server/.env.local << EOF
NODE_ENV=development
DATABASE_URL=postgresql://localhost:5432/noveltracker_dev
PORT=3000
LOG_LEVEL=debug
EOF

# Test (for CI)
cat > app/server/.env.test << EOF
NODE_ENV=test
DATABASE_URL=postgresql://localhost:5432/noveltracker_test
PORT=3001
LOG_LEVEL=silent
EOF

# Staging (example, not running)
cat > app/server/.env.staging.example << EOF
NODE_ENV=staging
DATABASE_URL=postgresql://staging-db:5432/noveltracker_staging
PORT=3000
LOG_LEVEL=info
API_URL=https://staging.noveltracker.com
EOF

# Production (example, not running)
cat > app/server/.env.production.example << EOF
NODE_ENV=production
DATABASE_URL=postgresql://prod-db:5432/noveltracker_prod
PORT=3000
LOG_LEVEL=warn
API_URL=https://api.noveltracker.com
EOF
```

**Update .gitignore:**

```bash
echo "app/server/.env*" >> .gitignore
echo "!app/server/.env*.example" >> .gitignore
```

#### Step 2: Create Test Database

```bash
# Create test DB
createdb noveltracker_test

# Or in psql:
psql postgres
CREATE DATABASE noveltracker_test;
\q
```

#### Step 3: Update Scripts to Support Environments

```json
// app/server/package.json
{
  "scripts": {
    "dev": "NODE_ENV=development node src/index.js",
    "test": "NODE_ENV=test npm run migrate:test && jest",
    "migrate": "node src/migrate.js",
    "migrate:test": "DATABASE_URL=postgresql://localhost:5432/noveltracker_test node src/migrate.js",
    "migrate:staging": "NODE_ENV=staging node src/migrate.js",
    "migrate:prod": "NODE_ENV=production node src/migrate.js"
  }
}
```

#### Step 4: Load Config Based on Environment

```javascript
// app/server/src/config.js
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env.{environment} or .env
const env = process.env.NODE_ENV || "development";
const envFile = join(__dirname, "..", `.env.${env}`);

dotenv.config({ path: envFile });

export const config = {
  nodeEnv: env,
  port: parseInt(process.env.PORT || "3000", 10),
  database: {
    url: process.env.DATABASE_URL,
  },
  logLevel: process.env.LOG_LEVEL || "info",
};

console.log(`Loaded config for environment: ${env}`);
```

#### Step 5: Update Tests to Use Test Database

```javascript
// app/tests/e2e/create-novel.spec.js
import { test, expect } from "@playwright/test";

test.beforeAll(async () => {
  // Ensure test DB is clean
  process.env.DATABASE_URL = "postgresql://localhost:5432/noveltracker_test";
  // Run migrations if needed
});

test("should create a novel", async ({ page }) => {
  await page.goto("http://localhost:5173");
  // ... test code
});
```

#### Step 6: Add CI/CD for Test Environment

```yaml
# .github/workflows/test.yml
name: Test

on:
  push:
    branches: [main, develop]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest

    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_DB: noveltracker_test
          POSTGRES_USER: test
          POSTGRES_PASSWORD: test
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: "20"

      - name: Install dependencies
        run: npm install

      - name: Run migrations
        run: npm run migrate:test
        env:
          DATABASE_URL: postgresql://test:test@localhost:5432/noveltracker_test

      - name: Run tests
        run: npm test
        env:
          DATABASE_URL: postgresql://test:test@localhost:5432/noveltracker_test
```

### Environment Parity (Keep Them Similar)

**The 12-Factor App** says environments should differ only in config, not code.

**What should be the same:**

- ✅ Same operating system
- ✅ Same database version (Postgres 16 everywhere)
- ✅ Same Node.js version
- ✅ Same dependencies (locked package-lock.json)
- ✅ Same Docker base image

**What should differ:**

- ⚠️ Configuration (URLs, secrets)
- ⚠️ Scale (1 server locally, 3+ in prod)
- ⚠️ Data volume (small locally, large in prod)

**How to ensure parity:**

```dockerfile
# Dockerfile (same image for all environments)
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
CMD ["node", "src/index.js"]

# Configuration injected at runtime:
docker run -e DATABASE_URL=$STAGING_DB noveltracker:latest  # Staging
docker run -e DATABASE_URL=$PROD_DB noveltracker:latest     # Production
```

### Best Practices

**1. Never develop directly on production**

```bash
# ❌ BAD
ssh production-server
nano src/index.js  # Editing live code
```

```bash
# ✅ GOOD
# Edit locally → commit → CI/CD deploys
```

**2. Use feature flags for incomplete features**

```javascript
// Don't deploy half-finished features
if (process.env.ENABLE_COMMENTS === "true") {
  app.use("/api/comments", commentsRouter);
}

// Staging: ENABLE_COMMENTS=true
// Production: ENABLE_COMMENTS=false (until ready)
```

**3. Test migrations on staging first**

```bash
# Never run migrations directly on production
# Always: Local → Test → Staging → (wait 1 day) → Production
```

**4. Monitor deployments**

```javascript
// Add /health endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    version: process.env.APP_VERSION,
    environment: process.env.NODE_ENV,
  });
});

// Monitor after deploy
while true; do curl https://api.noveltracker.com/health; sleep 5; done
```

**5. Document environment differences**

```markdown
# ENVIRONMENTS.md

## Local

- Database: localhost:5432
- 1 server
- Sample data

## Staging

- Database: staging-db.internal:5432
- 1 server (t3.small)
- Anonymized prod data
- URL: https://staging.noveltracker.com

## Production

- Database: prod-db.internal:5432 (RDS)
- 3 servers (t3.medium) behind ALB
- Real data
- URL: https://noveltracker.com
```

### Self-Check Questions

1. **What are the four standard environments?**
   - Answer: Local (dev), Test (CI), Staging (pre-prod), Production (live)

2. **What is the purpose of a staging environment?**
   - Answer: Final validation before production; mirrors production setup with production-like data

3. **Why should staging and production be nearly identical?**
   - Answer: To catch environment-specific bugs before production (same OS, DB version, dependencies)

4. **What is environment parity?**
   - Answer: Keeping environments similar; they should differ only in configuration, not code or infrastructure

5. **How should you manage secrets (passwords, API keys) across environments?**
   - Answer: Use environment variables or secrets vaults; never commit secrets to git

6. **What is a blue-green deployment?**
   - Answer: Deploy new version to "green" servers while "blue" serves users, then switch load balancer (zero downtime)

7. **Should you run database migrations directly on production?**
   - Answer: No; test on local → test → staging first, then run on production with rollback plan

8. **What should you do immediately after deploying to production?**
   - Answer: Monitor health checks, error rates, and logs; be ready to rollback if issues appear

---

**You now understand environment management!** This is critical for safely deploying NovelTracker without breaking production.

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

### CloudFront — Content Delivery Network (CDN)

#### What is a CDN?

**CDN** = Content Delivery Network — servers distributed globally that cache your content closer to users.

**Problem without CDN:**

```
User in Tokyo → Request → Server in Virginia (USA)
                         ↑
                    15,000 km away
                    200-300ms latency
```

**Solution with CDN:**

```
User in Tokyo → CloudFront Edge (Tokyo) → Server in Virginia
                     ↑                           ↑
                  5ms latency              Cached content
                  (90% of requests)        (only 10% hit origin)
```

**Benefits:**

- ✅ **Faster** — content served from nearby edge location
- ✅ **Cheaper** — less bandwidth from your origin server
- ✅ **Scalable** — CDN handles traffic spikes
- ✅ **Global** — users worldwide get fast experience
- ✅ **DDoS protection** — AWS Shield at edge locations

**What to cache:**

- ✅ Static files (images, CSS, JS)
- ✅ Frontend build (React app)
- ✅ API responses (with short TTL)
- ❌ User-specific data (don't cache)
- ❌ Frequently changing data

#### CloudFront vs Other CDNs

| CDN            | Best For           | Price                  | Integration                  |
| -------------- | ------------------ | ---------------------- | ---------------------------- |
| **CloudFront** | AWS users          | $0.085/GB              | Native AWS (S3, Lambda@Edge) |
| **Cloudflare** | Small/medium sites | Free tier, then $20/mo | Easy, any origin             |
| **Fastly**     | Real-time purging  | $0.12/GB               | Advanced VCL config          |
| **Akamai**     | Enterprise         | $$$$                   | Largest network              |

**NovelTracker:** Use CloudFront if on AWS, Cloudflare if not.

#### CloudFront Architecture

```
User Browser
    ↓
CloudFront Edge Location (closest to user)
    ↓ (cache miss)
CloudFront Regional Cache
    ↓ (cache miss)
Origin (S3 or EC2)
```

**Edge locations:** 400+ worldwide (every major city)

**Cache hit flow:**

```
1. User requests /static/logo.png
2. CloudFront edge checks cache
3. Cache hit → return cached file (5ms)
```

**Cache miss flow:**

```
1. User requests /static/logo.png
2. CloudFront edge cache miss
3. Fetch from regional cache or origin (200ms)
4. Cache at edge for next request
5. Return to user
```

#### Hands-On: Set Up CloudFront for NovelTracker

**Use case:** Serve frontend React app via CloudFront + S3.

**Step 1: Build Frontend**

```bash
cd app/client
npm run build

# Output: dist/ folder with optimized React app
```

**Step 2: Upload to S3**

```bash
# Create S3 bucket for frontend
aws s3 mb s3://noveltracker-frontend

# Upload build
aws s3 sync dist/ s3://noveltracker-frontend/

# Check uploaded files
aws s3 ls s3://noveltracker-frontend/
```

**Step 3: Create CloudFront Distribution**

**Console:**

1. Go to CloudFront console
2. Click "Create Distribution"
3. **Origin domain:** `noveltracker-frontend.s3.amazonaws.com`
4. **Origin access:** Origin Access Control (OAC) — recommended
5. **Default cache behavior:**
   - Viewer protocol policy: Redirect HTTP to HTTPS
   - Allowed HTTP methods: GET, HEAD, OPTIONS
   - Cache policy: CachingOptimized
6. **Settings:**
   - Alternate domain names: `noveltracker.com`
   - Custom SSL certificate: (choose from ACM)
   - Default root object: `index.html`
7. Click "Create"

**CLI (faster):**

```bash
# Create CloudFront distribution
aws cloudfront create-distribution --distribution-config file://cloudfront-config.json

# cloudfront-config.json
{
  "CallerReference": "noveltracker-frontend-2026",
  "Aliases": {
    "Quantity": 1,
    "Items": ["noveltracker.com"]
  },
  "DefaultRootObject": "index.html",
  "Origins": {
    "Quantity": 1,
    "Items": [
      {
        "Id": "S3-noveltracker-frontend",
        "DomainName": "noveltracker-frontend.s3.amazonaws.com",
        "S3OriginConfig": {
          "OriginAccessIdentity": ""
        }
      }
    ]
  },
  "DefaultCacheBehavior": {
    "TargetOriginId": "S3-noveltracker-frontend",
    "ViewerProtocolPolicy": "redirect-to-https",
    "AllowedMethods": {
      "Quantity": 3,
      "Items": ["GET", "HEAD", "OPTIONS"]
    },
    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",
    "Compress": true
  },
  "Comment": "NovelTracker Frontend",
  "Enabled": true
}
```

**Step 4: Configure S3 Bucket Policy**

CloudFront needs permission to read from S3:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontAccess",
      "Effect": "Allow",
      "Principal": {
        "Service": "cloudfront.amazonaws.com"
      },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::noveltracker-frontend/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::123456789012:distribution/E1234567890ABC"
        }
      }
    }
  ]
}
```

Apply:

```bash
aws s3api put-bucket-policy --bucket noveltracker-frontend --policy file://bucket-policy.json
```

**Step 5: Point Domain to CloudFront**

1. Get CloudFront distribution domain: `d1234abcd.cloudfront.net`
2. In Route 53 (or your DNS provider):
   - Create **A record** (Alias)
   - Name: `noveltracker.com`
   - Alias target: CloudFront distribution
   - Routing policy: Simple

**Step 6: Test**

```bash
# Check CloudFront distribution
curl -I https://noveltracker.com

# Should see:
# X-Cache: Hit from cloudfront
# X-Amz-Cf-Id: ...
```

Open browser: `https://noveltracker.com` → React app served from CloudFront!

#### CloudFront Cache Behaviors

**Problem:** Different files need different caching rules.

```
Static assets (logo.png)      → Cache for 1 year
HTML files (index.html)        → Cache for 5 minutes (or no cache)
API requests (/api/novels)     → Cache for 10 seconds
```

**Solution: Multiple cache behaviors**

```json
{
  "CacheBehaviors": [
    {
      "PathPattern": "/static/*",
      "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",
      "Compress": true,
      "ViewerProtocolPolicy": "redirect-to-https"
    },
    {
      "PathPattern": "/api/*",
      "CachePolicyId": "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
      "AllowedMethods": ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"],
      "ViewerProtocolPolicy": "https-only",
      "OriginRequestPolicyId": "216adef6-5c7f-47e4-b989-5492eafa07d3"
    },
    {
      "PathPattern": "/*.html",
      "CachePolicyId": "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
      "ViewerProtocolPolicy": "redirect-to-https"
    }
  ]
}
```

**Managed cache policies (AWS provides):**

- **CachingOptimized** — 1 day TTL, compresses, caches query strings
- **CachingDisabled** — no caching (pass through)
- **Elemental-MediaPackage** — for video streaming

#### Cache Invalidation

**Problem:** You deploy new code, but users still see old cached version.

**Solution 1: Versioned filenames (best)**

```
Old: /static/app.js
New: /static/app.v2.js  or  /static/app.abc123.js (hash)

Vite/Webpack automatically do this:
  /assets/app.df82c3a2.js
```

No invalidation needed — new URL = cache miss = fresh file.

**Solution 2: Invalidate cache (slower, costs money)**

```bash
# Invalidate all files
aws cloudfront create-invalidation \
  --distribution-id E1234567890ABC \
  --paths "/*"

# Invalidate specific files
aws cloudfront create-invalidation \
  --distribution-id E1234567890ABC \
  --paths "/index.html" "/static/app.js"
```

**Cost:** First 1,000 invalidations/month are free, then $0.005 per path.

**Solution 3: Set short TTL for HTML**

```
index.html → Cache for 5 minutes
JS/CSS files → Cache for 1 year (versioned filenames)
```

HTML refreshes quickly, but assets stay cached.

#### CloudFront + API (Cache API Responses)

**Use case:** Cache `/api/novels` for 10 seconds to reduce database load.

**Step 1: Add API origin**

```json
{
  "Origins": [
    {
      "Id": "S3-frontend",
      "DomainName": "noveltracker-frontend.s3.amazonaws.com"
    },
    {
      "Id": "API-backend",
      "DomainName": "api.noveltracker.com",
      "CustomOriginConfig": {
        "HTTPPort": 80,
        "HTTPSPort": 443,
        "OriginProtocolPolicy": "https-only"
      }
    }
  ]
}
```

**Step 2: Add cache behavior for /api**

```json
{
  "PathPattern": "/api/*",
  "TargetOriginId": "API-backend",
  "ViewerProtocolPolicy": "https-only",
  "AllowedMethods": ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"],
  "CachePolicyId": "custom-api-cache",
  "OriginRequestPolicyId": "AllViewer"
}
```

**Step 3: Create custom cache policy**

```json
{
  "Name": "API-Cache-10s",
  "MinTTL": 0,
  "MaxTTL": 10,
  "DefaultTTL": 10,
  "ParametersInCacheKeyAndForwardedToOrigin": {
    "EnableAcceptEncodingGzip": true,
    "EnableAcceptEncodingBrotli": true,
    "HeadersConfig": {
      "HeaderBehavior": "whitelist",
      "Headers": ["Authorization", "CloudFront-Viewer-Country"]
    },
    "QueryStringsConfig": {
      "QueryStringBehavior": "all"
    }
  }
}
```

**Result:**

```
User 1 → GET /api/novels → CloudFront → API (database query)
User 2 → GET /api/novels → CloudFront (cached) → 🚀 instant response
User 3 → GET /api/novels → CloudFront (cached) → 🚀 instant response

(10 seconds later, cache expires)

User 4 → GET /api/novels → CloudFront → API (new database query)
```

**When to cache API:**

- ✅ Public data that changes slowly (novel list)
- ✅ Heavy queries that don't need real-time updates
- ❌ User-specific data (profile, cart)
- ❌ POST/PUT/DELETE requests (never cache mutations)

#### Lambda@Edge (Advanced)

**Lambda@Edge** = run code at CloudFront edge locations (before/after cache).

**Use cases:**

1. **A/B testing** — route 50% to version A, 50% to version B
2. **Authentication** — check JWT at edge (before hitting origin)
3. **URL rewriting** — `/novels/123` → `/index.html?id=123`
4. **Geolocation** — redirect users based on country
5. **Image resizing** — resize images on-the-fly

**Example: Redirect /old-url to /new-url**

```javascript
// Lambda@Edge function
exports.handler = async (event) => {
  const request = event.Records[0].cf.request;

  if (request.uri === "/old-url") {
    return {
      status: "301",
      statusDescription: "Moved Permanently",
      headers: {
        location: [
          {
            key: "Location",
            value: "/new-url",
          },
        ],
      },
    };
  }

  return request;
};
```

Attach to CloudFront distribution → runs on every request.

#### CloudFront Monitoring

**CloudFront metrics (free):**

- Requests
- Bytes downloaded
- Error rate (4xx, 5xx)
- Cache hit ratio

**View in CloudWatch:**

```bash
aws cloudwatch get-metric-statistics \
  --namespace AWS/CloudFront \
  --metric-name Requests \
  --dimensions Name=DistributionId,Value=E1234567890ABC \
  --start-time 2026-11-25T00:00:00Z \
  --end-time 2026-11-25T23:59:59Z \
  --period 3600 \
  --statistics Sum
```

**Key metric: Cache Hit Ratio**

```
Cache Hit Ratio = (Cache Hits) / (Total Requests)

Good: > 80%
Bad: < 50%
```

**If cache hit ratio is low:**

- Increase TTL
- Remove unnecessary query strings from cache key
- Check if users are bypassing cache (cache-control headers)

#### CloudFront Pricing (2026)

**Data transfer out:**

- First 10 TB/month: $0.085/GB
- Next 40 TB/month: $0.080/GB
- Next 100 TB/month: $0.060/GB
- Over 150 TB/month: $0.050/GB

**HTTPS requests:**

- $0.0100 per 10,000 requests

**Example: NovelTracker with 100k monthly users**

```
Assumptions:
- 100,000 users/month
- 10 page views per user = 1M requests
- 2 MB per page = 2 TB data transfer

Costs:
- Data transfer: 2,000 GB × $0.085 = $170
- Requests: 1,000,000 / 10,000 × $0.01 = $1
- Total: $171/month

With 80% cache hit ratio:
- Origin requests: 200,000 (not 1M)
- Origin data transfer: 400 GB (not 2 TB)
- Saves $136 on origin bandwidth
```

**Free tier:**

- 1 TB data transfer out per month (first 12 months)
- 10,000,000 HTTP/HTTPS requests

#### Best Practices

**1. Use versioned filenames**

```
/assets/app.df82c3a2.js  ← Good (hash in filename)
/assets/app.js           ← Bad (must invalidate on deploy)
```

**2. Set appropriate TTLs**

```
HTML files:        5 minutes (or no cache)
JS/CSS/images:     1 year (versioned filenames)
API responses:     10-60 seconds
```

**3. Enable compression**

```json
{
  "Compress": true // CloudFront compresses text files (HTML, CSS, JS)
}
```

**4. Use HTTPS only**

```json
{
  "ViewerProtocolPolicy": "redirect-to-https"
}
```

**5. Enable logging**

```json
{
  "Logging": {
    "Enabled": true,
    "Bucket": "noveltracker-logs.s3.amazonaws.com",
    "Prefix": "cloudfront/"
  }
}
```

**6. Set up alarms**

```bash
# Alert if error rate > 5%
aws cloudwatch put-metric-alarm \
  --alarm-name cloudfront-high-error-rate \
  --metric-name 5xxErrorRate \
  --namespace AWS/CloudFront \
  --statistic Average \
  --period 300 \
  --threshold 5 \
  --comparison-operator GreaterThanThreshold
```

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

#### What Is a Proxy?

A **proxy** is a middleman. It receives a request, sends it on, and passes the
response back. A **forward proxy** and a **reverse proxy** do this for different sides:

| Type                                          | Who sets it up?                       | Example                                                                                                     |
| --------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Forward proxy** (often just called a proxy) | The caller or their organization      | A school routes students' web requests through a proxy that can block certain sites before contacting them. |
| **Reverse proxy**                             | The people running the website or app | A website receives requests at one address and forwards API requests to its backend server.                 |

**NovelTracker example:** Your browser asks Vite for `/api/novels` on port `5173`.
Vite forwards that request to Express on port `3000` and passes the response
back. Vite is acting as a **reverse proxy** for those API requests. The browser
only needs to know the Vite address.

**Rule of thumb:** A forward proxy sends requests on behalf of the **caller**;
a reverse proxy receives requests on behalf of the **server**.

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

#### Traefik — Modern Reverse Proxy Alternative

**Traefik** is a modern, cloud-native reverse proxy and load balancer designed for microservices and containers.

**Traefik vs Nginx:**

| Feature               | **Traefik**                   | **Nginx**                      |
| --------------------- | ----------------------------- | ------------------------------ |
| **Configuration**     | Automatic (service discovery) | Manual config files            |
| **Let's Encrypt**     | Built-in, automatic           | Manual with Certbot            |
| **Docker/Kubernetes** | Native integration            | Requires config                |
| **Dynamic updates**   | No restart needed             | Reload config                  |
| **Dashboard**         | Built-in UI                   | Paid (Nginx Plus)              |
| **Learning curve**    | Easy for containers           | Steeper initially              |
| **Performance**       | Very good                     | Excellent                      |
| **Best for**          | Microservices, Docker, k8s    | Traditional apps, static sites |

**When to use Traefik:**

- ✅ Running Docker or Kubernetes
- ✅ Want automatic Let's Encrypt certificates
- ✅ Microservices architecture
- ✅ Prefer configuration as code (labels, annotations)

**When to use Nginx:**

- ✅ Traditional VM-based deployment
- ✅ Need maximum performance for static files
- ✅ Already familiar with Nginx
- ✅ Complex custom configurations

#### Traefik Architecture

```
User Browser
     ↓ HTTPS (port 443)
   Traefik (edge router)
     ↓ auto-discovery
  Backend Containers (Docker/k8s)
```

**Key concepts:**

- **Entrypoints** — Ports Traefik listens on (80, 443)
- **Routers** — Match requests to services (by domain, path)
- **Services** — Backend servers to forward to
- **Middlewares** — Transform requests (auth, rate limit, headers)
- **Providers** — Where Traefik discovers configuration (Docker, k8s, files)

#### Hands-On: Traefik with Docker

**Step 1: Create docker-compose.yml with Traefik**

```yaml
# docker-compose.yml
version: "3.8"

services:
  traefik:
    image: traefik:v2.11
    ports:
      - "80:80"
      - "443:443"
      - "8080:8080" # Dashboard
    command:
      - --api.dashboard=true
      - --api.insecure=true # For local dev only
      - --providers.docker=true
      - --providers.docker.exposedbydefault=false
      - --entrypoints.web.address=:80
      - --entrypoints.websecure.address=:443
      - --certificatesresolvers.myresolver.acme.email=you@example.com
      - --certificatesresolvers.myresolver.acme.storage=/letsencrypt/acme.json
      - --certificatesresolvers.myresolver.acme.httpchallenge.entrypoint=web
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - ./letsencrypt:/letsencrypt
    networks:
      - traefik-net

  noveltracker-server:
    build: ./app/server
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.api.rule=Host(`noveltracker.com`) && PathPrefix(`/api`)"
      - "traefik.http.routers.api.entrypoints=websecure"
      - "traefik.http.routers.api.tls.certresolver=myresolver"
      - "traefik.http.services.api.loadbalancer.server.port=3000"
    environment:
      DATABASE_URL: postgresql://db:5432/noveltracker
    networks:
      - traefik-net
    depends_on:
      - db

  noveltracker-client:
    build: ./app/client
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.frontend.rule=Host(`noveltracker.com`)"
      - "traefik.http.routers.frontend.entrypoints=websecure"
      - "traefik.http.routers.frontend.tls.certresolver=myresolver"
      - "traefik.http.services.frontend.loadbalancer.server.port=80"
    networks:
      - traefik-net

  db:
    image: postgres:16
    environment:
      POSTGRES_DB: noveltracker
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    volumes:
      - postgres-data:/var/lib/postgresql/data
    networks:
      - traefik-net

networks:
  traefik-net:

volumes:
  postgres-data:
```

**Step 2: Start Everything**

```bash
docker-compose up -d

# Check Traefik dashboard
open http://localhost:8080

# Check your app
open https://noveltracker.com
```

**What just happened:**

1. Traefik started and listened on ports 80 and 443
2. Traefik discovered your containers via Docker labels
3. Traefik automatically requested Let's Encrypt certificates
4. Traefik routed `noveltracker.com/api` → server
5. Traefik routed `noveltracker.com/` → client

**No manual Nginx config files needed!**

#### Traefik Labels Explained

**Basic routing:**

```yaml
labels:
  # Enable Traefik for this container
  - "traefik.enable=true"

  # Match requests to noveltracker.com
  - "traefik.http.routers.myapp.rule=Host(`noveltracker.com`)"

  # Use HTTPS entrypoint
  - "traefik.http.routers.myapp.entrypoints=websecure"

  # Automatic Let's Encrypt certificate
  - "traefik.http.routers.myapp.tls.certresolver=myresolver"

  # Container port (not published port)
  - "traefik.http.services.myapp.loadbalancer.server.port=3000"
```

**Path-based routing:**

```yaml
# Route /api to server
- "traefik.http.routers.api.rule=Host(`noveltracker.com`) && PathPrefix(`/api`)"

# Route / to client
- "traefik.http.routers.frontend.rule=Host(`noveltracker.com`)"
```

**Multiple domains:**

```yaml
- "traefik.http.routers.myapp.rule=Host(`noveltracker.com`) || Host(`www.noveltracker.com`)"
```

**Middleware (rate limiting):**

```yaml
# Define middleware
- "traefik.http.middlewares.ratelimit.ratelimit.average=100"
- "traefik.http.middlewares.ratelimit.ratelimit.burst=50"

# Use middleware
- "traefik.http.routers.api.middlewares=ratelimit"
```

**Middleware (auth):**

```yaml
# Basic auth
- "traefik.http.middlewares.auth.basicauth.users=admin:$$apr1$$..."

# Apply to router
- "traefik.http.routers.dashboard.middlewares=auth"
```

#### Traefik Dashboard

**Access at:** `http://localhost:8080` (when `api.insecure=true`)

**What you see:**

- All routers (HTTP routes)
- All services (backend servers)
- All middlewares
- TLS certificates
- Metrics

**Example:**

```
Routers:
  api@docker
    Rule: Host(`noveltracker.com`) && PathPrefix(`/api`)
    Service: api@docker
    Status: ✅ Running

  frontend@docker
    Rule: Host(`noveltracker.com`)
    Service: frontend@docker
    Status: ✅ Running

Services:
  api@docker
    Server: 172.18.0.5:3000
    Status: ✅ Healthy

  frontend@docker
    Server: 172.18.0.6:80
    Status: ✅ Healthy

Certificates:
  noveltracker.com
    Issuer: Let's Encrypt
    Expires: 2026-02-25
```

#### Traefik Static vs Dynamic Configuration

**Static config** (startup only, requires restart):

```yaml
# traefik.yml
entryPoints:
  web:
    address: ":80"
  websecure:
    address: ":443"

providers:
  docker: {}

api:
  dashboard: true
```

**Dynamic config** (auto-updated, no restart):

```yaml
# Docker labels (discovered automatically)
labels:
  - "traefik.http.routers.api.rule=Host(`noveltracker.com`)"
```

#### Traefik File Provider (Alternative to Docker)

If not using Docker:

```yaml
# traefik.yml
providers:
  file:
    filename: /etc/traefik/dynamic.yml
    watch: true # Auto-reload on change
```

```yaml
# dynamic.yml
http:
  routers:
    api:
      rule: "Host(`noveltracker.com`) && PathPrefix(`/api`)"
      service: api
      entryPoints:
        - websecure
      tls:
        certResolver: myresolver

  services:
    api:
      loadBalancer:
        servers:
          - url: "http://localhost:3000"
```

#### Traefik Production Setup

**Security:**

```yaml
# docker-compose.yml (production)
services:
  traefik:
    command:
      # Disable insecure dashboard
      - --api.dashboard=true
      - --api.insecure=false # Secure dashboard

      # Production TLS
      - --entrypoints.web.http.redirections.entrypoint.to=websecure
      - --entrypoints.web.http.redirections.entrypoint.scheme=https

      # Security headers
      - --entrypoints.websecure.http.tls.options=default

    labels:
      # Dashboard behind auth
      - "traefik.enable=true"
      - "traefik.http.routers.dashboard.rule=Host(`traefik.noveltracker.com`)"
      - "traefik.http.routers.dashboard.service=api@internal"
      - "traefik.http.routers.dashboard.entrypoints=websecure"
      - "traefik.http.routers.dashboard.middlewares=dashboard-auth"
      - "traefik.http.middlewares.dashboard-auth.basicauth.users=admin:$$apr1$$..."
```

**Generate password:**

```bash
# Install htpasswd
sudo apt-get install apache2-utils

# Generate password (user: admin, password: secret)
echo $(htpasswd -nb admin secret) | sed -e s/\\$/\\$\\$/g
# Output: admin:$$apr1$$...

# Use in Docker Compose (note the $$ escaping)
```

#### Traefik + Let's Encrypt Best Practices

**1. Use staging environment first (avoid rate limits):**

```yaml
# Test with Let's Encrypt staging
- --certificatesresolvers.myresolver.acme.caserver=https://acme-staging-v02.api.letsencrypt.org/directory

# After testing works, switch to production
- --certificatesresolvers.myresolver.acme.caserver=https://acme-v02.api.letsencrypt.org/directory
```

**2. Persist certificates:**

```yaml
volumes:
  - ./letsencrypt:/letsencrypt

# letsencrypt/acme.json stores certificates (must be chmod 600)
```

**3. Use DNS challenge for wildcard certificates:**

```yaml
- --certificatesresolvers.myresolver.acme.dnschallenge=true
- --certificatesresolvers.myresolver.acme.dnschallenge.provider=cloudflare
- --certificatesresolvers.myresolver.acme.dnschallenge.resolvers=1.1.1.1:53

environment:
  CF_API_EMAIL: you@example.com
  CF_API_KEY: your-cloudflare-api-key
```

This gets you `*.noveltracker.com` certificate (covers all subdomains).

---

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

#### k9s — Terminal UI for Kubernetes (view ports, forward ports)

**k9s** is a terminal UI for Kubernetes — think "htop for your cluster".
It uses the same kubeconfig as `kubectl` (`~/.kube/config`), so anything you can
do with `kubectl` you can do by browsing instead of typing long commands:
watch pods, tail logs, open a shell, and see **ports** at a glance.

**Why use it here:** k9s continuously refreshes resources and shows the
**ports** of every Service and Pod (`port`, `targetPort`, `containerPort`). It can
also **port-forward** any Pod or Service with one keystroke (`Shift-F`) — handy to
reach a container (e.g. the NovelTracker API on port 3000) without editing a
manifest or remembering a `kubectl port-forward` command.

**Install and launch:**

```bash
# macOS
brew install k9s

# Open the current context (all namespaces)
k9s

# Start in a namespace / a specific cluster
k9s -n noveltracker
k9s --context minikube

# Safe browse mode: no edits, deletes, or other writes
k9s --readonly
```

**Core navigation (press `?` inside k9s for the full list):**

| Key                                   | Action                                                             |
| ------------------------------------- | ------------------------------------------------------------------ |
| `:pods` `:deploy` `:svc` `:ns` `:ctx` | Jump to a view (pods, deployments, services, namespaces, contexts) |
| `j` / `k` (or arrows)                 | Move up/down the list                                              |
| `/pattern`                            | Filter the current list                                            |
| `d`                                   | Describe the resource (like `kubectl describe`)                    |
| `l`                                   | Show logs (streaming)                                              |
| `s`                                   | Open a shell in the container (`kubectl exec`)                     |
| `e`                                   | Edit the live manifest                                             |
| `y`                                   | View YAML                                                          |
| `Ctrl-d`                              | Delete the resource (careful!)                                     |
| `:q`                                  | Quit                                                               |

**Ports: view and change**

Kubernetes ports are declared in the manifest — a Service's `port` (what clients
call), `targetPort` (the container port), and `nodePort`; a Pod's `containerPort`.
To actually _change_ one you edit the YAML and re-apply:

```bash
# Change the Service port/targetPort, save, and it re-applies
kubectl edit svc/noveltracker-server -n noveltracker

# Or in k9s: highlight the Service, press e, edit, then :w to write
```

Usually you don't need to change the manifest just to reach a service from your
laptop — you **port-forward** instead. In k9s: select the Pod or Service and press
`Shift-F`, then enter `localPort:containerPort` (defaults to the container port):

```text
# k9s port-forward prompt
3000:3000    # localhost:3000 -> pod:3000   (NovelTracker API)
5432:5432    # localhost:5432 -> pod:5432   (PostgreSQL)
8080:80      # localhost:8080 -> service:80
```

The same thing by hand:

```bash
kubectl port-forward svc/noveltracker-server 3000:3000 -n noveltracker
```

This is the cluster equivalent of the local ports you set with `PORT=3000` in
`.env` or `docker-compose.yml`: nothing in the cluster changes — you just open a
tunnel from your machine to the Pod.

**Try it with NovelTracker** (after the Minikube hands-on task below):

```bash
k9s -n noveltracker        # browse the namespace

# :pods  -> select noveltracker-server-* -> l (logs) -> s (shell)
# :svc   -> select the API Service      -> Shift-F -> 3000:3000
curl http://localhost:3000/health
```

**Tips:** k9s is a client only — it changes nothing until you press a key that
writes, and `--readonly` disables those keys entirely. Customize it with skins,
`:alias`, and plugins (see the k9s docs). It is optional: `kubectl` still does
everything; k9s just makes it faster to _see_ and _reach_ what is running.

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

### Traefik as Kubernetes Ingress Controller

**Traefik** can replace Nginx as a Kubernetes Ingress Controller with automatic service discovery and Let's Encrypt integration.

**Traefik Ingress vs Nginx Ingress:**

| Feature           | **Traefik Ingress**              | **Nginx Ingress**              |
| ----------------- | -------------------------------- | ------------------------------ |
| **Setup**         | Helm install, done               | Helm install, more config      |
| **Configuration** | Annotations + CRDs               | Annotations                    |
| **Let's Encrypt** | Built-in cert manager            | External cert-manager needed   |
| **Dashboard**     | Built-in                         | None (unless Nginx Plus)       |
| **TCP/UDP**       | Native support                   | Requires ConfigMap             |
| **Middleware**    | Rich (rate limit, auth, etc.)    | Basic                          |
| **Performance**   | Very good                        | Excellent                      |
| **Best for**      | Microservices, rapid development | High-traffic, production scale |

#### Install Traefik in Kubernetes

**Step 1: Install with Helm**

```bash
# Add Traefik Helm repo
helm repo add traefik https://traefik.github.io/charts
helm repo update

# Install Traefik
helm install traefik traefik/traefik \
  --namespace traefik \
  --create-namespace \
  --set dashboard.enabled=true \
  --set ports.web.redirectTo.port=websecure

# Check installation
kubectl get pods -n traefik
kubectl get svc -n traefik
```

**Step 2: Expose Traefik Dashboard**

```yaml
# traefik-dashboard.yaml
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: traefik-dashboard
  namespace: traefik
spec:
  entryPoints:
    - web
  routes:
    - match: Host(`traefik.noveltracker.com`)
      kind: Rule
      services:
        - name: api@internal
          kind: TraefikService
```

```bash
kubectl apply -f traefik-dashboard.yaml

# Access dashboard
kubectl port-forward -n traefik svc/traefik 8080:9000
open http://localhost:8080/dashboard/
```

#### Deploy NovelTracker with Traefik Ingress

**Step 1: Deploy Application**

```yaml
# k8s/noveltracker-deployment.yaml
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
          image: noveltracker/server:latest
          ports:
            - containerPort: 3000
          env:
            - name: DATABASE_URL
              value: "postgresql://db:5432/noveltracker"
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
```

**Step 2: Create Traefik Ingress**

```yaml
# k8s/noveltracker-ingress.yaml
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: noveltracker
  namespace: noveltracker
spec:
  entryPoints:
    - websecure
  routes:
    # API routes
    - match: Host(`noveltracker.com`) && PathPrefix(`/api`)
      kind: Rule
      services:
        - name: noveltracker-server
          port: 80

    # Frontend routes
    - match: Host(`noveltracker.com`)
      kind: Rule
      services:
        - name: noveltracker-client
          port: 80

  tls:
    certResolver: letsencrypt
```

**Apply:**

```bash
kubectl apply -f k8s/noveltracker-deployment.yaml
kubectl apply -f k8s/noveltracker-ingress.yaml

# Check ingress
kubectl get ingressroute -n noveltracker
kubectl describe ingressroute noveltracker -n noveltracker
```

#### Traefik CRDs (Custom Resources)

Traefik adds custom Kubernetes resources:

**1. IngressRoute** (replaces standard Ingress)

```yaml
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: myapp
spec:
  entryPoints:
    - websecure
  routes:
    - match: Host(`example.com`)
      kind: Rule
      services:
        - name: myapp
          port: 80
  tls:
    certResolver: letsencrypt
```

**2. Middleware** (rate limiting, auth, etc.)

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: rate-limit
  namespace: noveltracker
spec:
  rateLimit:
    average: 100
    burst: 50

---
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: basic-auth
  namespace: noveltracker
spec:
  basicAuth:
    secret: authsecret # kubectl create secret generic authsecret --from-literal=users=...
```

**Use middleware in IngressRoute:**

```yaml
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: noveltracker-api
spec:
  routes:
    - match: Host(`noveltracker.com`) && PathPrefix(`/api`)
      kind: Rule
      middlewares:
        - name: rate-limit
      services:
        - name: noveltracker-server
          port: 80
```

**3. IngressRouteTCP** (TCP traffic)

```yaml
apiVersion: traefik.io/v1alpha1
kind: IngressRouteTCP
metadata:
  name: postgres
spec:
  entryPoints:
    - postgres
  routes:
    - match: HostSNI(`*`)
      services:
        - name: postgresql
          port: 5432
```

**4. TLSOption** (TLS configuration)

```yaml
apiVersion: traefik.io/v1alpha1
kind: TLSOption
metadata:
  name: default
  namespace: traefik
spec:
  minVersion: VersionTLS12
  cipherSuites:
    - TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256
    - TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384
```

#### Automatic Let's Encrypt with Traefik

**Step 1: Configure cert resolver in Helm values**

```yaml
# traefik-values.yaml
additionalArguments:
  - --certificatesresolvers.letsencrypt.acme.email=you@example.com
  - --certificatesresolvers.letsencrypt.acme.storage=/data/acme.json
  - --certificatesresolvers.letsencrypt.acme.httpchallenge.entrypoint=web

persistence:
  enabled: true
  size: 1Gi
```

```bash
helm upgrade traefik traefik/traefik \
  --namespace traefik \
  -f traefik-values.yaml
```

**Step 2: Request certificate in IngressRoute**

```yaml
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: noveltracker
spec:
  entryPoints:
    - websecure
  routes:
    - match: Host(`noveltracker.com`)
      kind: Rule
      services:
        - name: noveltracker-server
          port: 80
  tls:
    certResolver: letsencrypt # Automatic cert from Let's Encrypt
```

**That's it!** Traefik automatically:

1. Requests certificate from Let's Encrypt
2. Stores in `/data/acme.json`
3. Renews before expiry
4. Serves HTTPS traffic

#### Traefik Middlewares for NovelTracker

**1. Rate Limiting**

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: api-rate-limit
  namespace: noveltracker
spec:
  rateLimit:
    average: 100 # 100 requests per second average
    burst: 200 # Allow burst up to 200
    period: 1s
---
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: noveltracker-api
spec:
  routes:
    - match: Host(`noveltracker.com`) && PathPrefix(`/api`)
      middlewares:
        - name: api-rate-limit
      services:
        - name: noveltracker-server
          port: 80
```

**2. CORS Headers**

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: cors-headers
spec:
  headers:
    accessControlAllowOriginList:
      - "https://noveltracker.com"
    accessControlAllowMethods:
      - GET
      - POST
      - PUT
      - DELETE
    accessControlAllowHeaders:
      - Content-Type
      - Authorization
    accessControlMaxAge: 100
```

**3. Strip Prefix**

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: strip-api-prefix
spec:
  stripPrefix:
    prefixes:
      - /api
---
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: noveltracker-api
spec:
  routes:
    - match: Host(`noveltracker.com`) && PathPrefix(`/api`)
      middlewares:
        - name: strip-api-prefix
      services:
        - name: noveltracker-server # Receives /novels instead of /api/novels
          port: 80
```

**4. Basic Auth**

```bash
# Create secret with htpasswd
htpasswd -c auth admin
kubectl create secret generic authsecret \
  --from-file=users=auth \
  -n noveltracker
```

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: admin-auth
  namespace: noveltracker
spec:
  basicAuth:
    secret: authsecret
---
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: traefik-dashboard
spec:
  routes:
    - match: Host(`traefik.noveltracker.com`)
      middlewares:
        - name: admin-auth
      services:
        - name: api@internal
          kind: TraefikService
```

**5. Redirect HTTP → HTTPS**

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: https-redirect
spec:
  redirectScheme:
    scheme: https
    permanent: true
---
apiVersion: traefik.io/v1alpha1
kind: IngressRoute
metadata:
  name: noveltracker-http
spec:
  entryPoints:
    - web
  routes:
    - match: Host(`noveltracker.com`)
      middlewares:
        - name: https-redirect
      services:
        - name: noveltracker-server
          port: 80
```

#### Traefik Monitoring & Observability

**Metrics endpoint:**

```yaml
# traefik-values.yaml
metrics:
  prometheus:
    enabled: true
    entryPoint: metrics
```

**Prometheus scrape config:**

```yaml
- job_name: "traefik"
  static_configs:
    - targets: ["traefik.traefik.svc.cluster.local:9100"]
```

**Key metrics:**

- `traefik_entrypoint_requests_total` — Total requests per entrypoint
- `traefik_service_requests_total` — Requests per backend service
- `traefik_service_request_duration_seconds` — Response time
- `traefik_service_requests_bytes_total` — Bytes transferred

**Grafana dashboard:**

```
Dashboard ID: 4475 (official Traefik dashboard)
```

Import in Grafana → shows request rate, response times, error rates.

#### Traefik vs Nginx Ingress: When to Use Each

**Use Traefik when:**

- ✅ You want automatic Let's Encrypt (no external cert-manager)
- ✅ You need a built-in dashboard
- ✅ You prefer CRDs over annotations
- ✅ You need rich middlewares (rate limit, circuit breaker, retry)
- ✅ You're building microservices with dynamic routing
- ✅ You want TCP/UDP ingress without extra config

**Use Nginx Ingress when:**

- ✅ You need maximum performance (Nginx is faster)
- ✅ You already use cert-manager for certificates
- ✅ You need advanced Nginx features (Lua scripting, etc.)
- ✅ You have very high traffic (100k+ req/s)
- ✅ You prefer the standard Ingress resource (not CRDs)

**NovelTracker recommendation:** Start with Traefik for ease of use, switch to Nginx if performance becomes critical.

---

### Helm — Kubernetes Package Manager

#### What is Helm?

**Helm** is the package manager for Kubernetes — think `apt`, `yum`, or `npm` for Kubernetes.

**Without Helm:**

```bash
# You need 10+ YAML files for one app:
kubectl apply -f deployment.yaml
kubectl apply -f service.yaml
kubectl apply -f configmap.yaml
kubectl apply -f secret.yaml
kubectl apply -f ingress.yaml
kubectl apply -f hpa.yaml
# ... and manage them all separately
```

**With Helm:**

```bash
# One command installs everything:
helm install noveltracker ./noveltracker-chart

# Upgrade:
helm upgrade noveltracker ./noveltracker-chart

# Rollback:
helm rollback noveltracker 1
```

**Key concepts:**

**1. Chart** — a package of Kubernetes resources.

```
noveltracker-chart/
├── Chart.yaml          # Metadata (name, version)
├── values.yaml         # Default configuration
└── templates/          # Kubernetes YAML templates
    ├── deployment.yaml
    ├── service.yaml
    └── ingress.yaml
```

**2. Release** — an instance of a chart running in your cluster.

```
helm install noveltracker-prod ./noveltracker-chart
helm install noveltracker-staging ./noveltracker-chart
# Same chart, two releases (prod and staging)
```

**3. Values** — configuration that customizes a chart.

```yaml
# values-prod.yaml
replicaCount: 3
image:
  tag: "1.5.0"
resources:
  limits:
    memory: "1Gi"

# values-staging.yaml
replicaCount: 1
image:
  tag: "1.6.0-beta"
resources:
  limits:
    memory: "512Mi"
```

Install with different values:

```bash
helm install prod ./chart -f values-prod.yaml
helm install staging ./chart -f values-staging.yaml
```

**4. Repository** — where charts are stored and shared.

```bash
# Add Helm repos
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx

# Search for charts
helm search repo postgresql
helm search repo nginx

# Install from repo
helm install my-db bitnami/postgresql
```

#### Why Use Helm?

| Without Helm                | With Helm                             |
| --------------------------- | ------------------------------------- |
| Manage 10+ YAML files       | One chart directory                   |
| Copy-paste for staging/prod | One chart + multiple values files     |
| Manual version tracking     | Built-in release history              |
| Hard to rollback            | `helm rollback` to any version        |
| No package sharing          | Public Helm repos (like npm registry) |

**Example: Deploy PostgreSQL**

```bash
# Without Helm: write deployment.yaml, service.yaml, pvc.yaml, secret.yaml...
# 100+ lines of YAML

# With Helm:
helm install my-db bitnami/postgresql \
  --set auth.username=noveltracker \
  --set auth.password=secret123 \
  --set persistence.size=10Gi
# Done! PostgreSQL is running
```

#### Hands-On: Create a Helm Chart for NovelTracker

**Step 1: Install Helm**

```bash
# macOS
brew install helm

# Or download from https://helm.sh/docs/intro/install/

# Verify
helm version
```

**Step 2: Create Chart Structure**

```bash
cd /path/to/NovelTracker
helm create noveltracker-chart

# This creates:
# noveltracker-chart/
# ├── Chart.yaml
# ├── values.yaml
# └── templates/
```

**Step 3: Edit Chart.yaml**

```yaml
apiVersion: v2
name: noveltracker
description: A Helm chart for NovelTracker
type: application
version: 1.0.0
appVersion: "1.0.0"
```

**Step 4: Edit values.yaml**

```yaml
replicaCount: 2

image:
  repository: noveltracker/server
  tag: "1.0.0"
  pullPolicy: IfNotPresent

service:
  type: ClusterIP
  port: 3000

ingress:
  enabled: true
  hosts:
    - host: noveltracker.com
      paths:
        - path: /
          pathType: Prefix

env:
  - name: DATABASE_URL
    value: "postgresql://user:pass@db:5432/noveltracker"
  - name: PORT
    value: "3000"

resources:
  limits:
    cpu: 500m
    memory: 512Mi
  requests:
    cpu: 250m
    memory: 256Mi
```

**Step 5: Edit templates/deployment.yaml**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "noveltracker.fullname" . }}
  labels:
    {{- include "noveltracker.labels" . | nindent 4 }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      {{- include "noveltracker.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "noveltracker.selectorLabels" . | nindent 8 }}
    spec:
      containers:
      - name: server
        image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
        ports:
        - containerPort: {{ .Values.service.port }}
        env:
        {{- toYaml .Values.env | nindent 8 }}
        resources:
        {{- toYaml .Values.resources | nindent 10 }}
```

**Step 6: Install the Chart**

```bash
# Dry-run to check for errors
helm install noveltracker ./noveltracker-chart --dry-run --debug

# Install for real
helm install noveltracker ./noveltracker-chart

# Check status
helm status noveltracker

# List all releases
helm list
```

**Step 7: Upgrade the Chart**

```bash
# Change something in values.yaml (e.g., replicaCount: 3)

# Upgrade
helm upgrade noveltracker ./noveltracker-chart

# Check revision history
helm history noveltracker
```

**Step 8: Rollback if Needed**

```bash
# Rollback to previous version
helm rollback noveltracker

# Or rollback to specific revision
helm rollback noveltracker 2
```

**Step 9: Uninstall**

```bash
helm uninstall noveltracker
```

#### Common Helm Commands

```bash
# Search for charts
helm search hub redis           # Search Artifact Hub
helm search repo postgresql     # Search added repos

# Add repos
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update

# Install
helm install my-release chart-name
helm install my-release chart-name --set key=value
helm install my-release chart-name -f custom-values.yaml

# Upgrade
helm upgrade my-release chart-name

# History & Rollback
helm history my-release
helm rollback my-release 2

# List & Status
helm list
helm status my-release

# Uninstall
helm uninstall my-release

# Package & Share
helm package ./my-chart          # Creates my-chart-1.0.0.tgz
helm push my-chart-1.0.0.tgz oci://registry
```

#### Helm Best Practices

**1. Use `.Values` for everything that might change**

```yaml
# Bad (hardcoded):
replicas: 3

# Good (configurable):
replicas: {{ .Values.replicaCount }}
```

**2. Provide sensible defaults in `values.yaml`**

```yaml
# values.yaml
replicaCount: 2 # Safe default
image:
  tag: "latest" # Can override in prod
```

**3. Use separate values files per environment**

```bash
helm install prod ./chart -f values-prod.yaml
helm install staging ./chart -f values-staging.yaml
```

**4. Version your charts properly**

```yaml
# Chart.yaml
version: 1.2.0 # Chart version (bump when YAML changes)
appVersion: "2.3.0" # App version (your Docker image tag)
```

**5. Test before installing**

```bash
# Lint
helm lint ./my-chart

# Dry-run
helm install my-release ./my-chart --dry-run --debug

# Template (see rendered YAML)
helm template my-release ./my-chart
```

#### When to Use Helm for NovelTracker

**Use Helm when:**

- ✅ You deploy to multiple environments (dev, staging, prod)
- ✅ You have 5+ Kubernetes YAML files
- ✅ You need easy rollbacks
- ✅ You want to share your deployment setup

**Don't use Helm when:**

- ❌ You have 1-2 simple YAML files
- ❌ You're just learning Kubernetes (learn kubectl first)
- ❌ You deploy once and never change it

**For NovelTracker:** Start with plain Kubernetes YAML (Phase 11). Add Helm later when you have staging + production environments and want easier management.

---

**You now understand Kubernetes basics!** This is enough to run NovelTracker in a production Kubernetes cluster.

---

## Phase 11B: Terraform — Infrastructure as Code

---

### Core Concepts

#### What is Infrastructure as Code (IaC)?

**Problem (Manual Infrastructure):**

```
1. Log into AWS console
2. Click "Create EC2 instance"
3. Choose t3.medium, 20GB disk, security group...
4. Repeat for staging and production
5. Hope you configured both the same way
6. Document in a Word doc that gets outdated
```

**Solution (Infrastructure as Code):**

```terraform
# ec2.tf
resource "aws_instance" "server" {
  ami           = "ami-0c55b159cbfafe1f0"
  instance_type = "t3.medium"

  root_block_device {
    volume_size = 20
  }

  tags = {
    Name = "noveltracker-${var.environment}"
  }
}
```

```bash
terraform apply  # Creates infrastructure
# Same config for staging and prod (just change var.environment)
```

**Benefits:**

- ✅ **Reproducible** — same code = same infrastructure
- ✅ **Version controlled** — Git tracks infrastructure changes
- ✅ **Reviewable** — PR review for infrastructure changes
- ✅ **Documented** — code IS the documentation
- ✅ **Automated** — CI/CD can apply changes

#### Terraform vs Alternatives

| Tool               | Language                        | Cloud Support            | State Management | Best For                           |
| ------------------ | ------------------------------- | ------------------------ | ---------------- | ---------------------------------- |
| **Terraform**      | HCL (HashiCorp Config Language) | Multi-cloud              | Remote state     | Multi-cloud, flexibility           |
| **CloudFormation** | YAML/JSON                       | AWS only                 | AWS-managed      | AWS-only projects                  |
| **Pulumi**         | TypeScript/Python/Go            | Multi-cloud              | Remote state     | Developers who prefer real code    |
| **Ansible**        | YAML                            | Config management        | No state         | Server configuration               |
| **CDK**            | TypeScript/Python               | AWS (via CloudFormation) | AWS-managed      | AWS with real programming language |

**NovelTracker:** Use Terraform (multi-cloud, widely adopted).

#### Terraform Workflow

```
1. Write config (.tf files)
     ↓
2. terraform init (download providers)
     ↓
3. terraform plan (preview changes)
     ↓
4. Review plan
     ↓
5. terraform apply (create resources)
     ↓
6. Infrastructure is live
```

### Hands-On: Deploy NovelTracker with Terraform

#### Step 1: Install Terraform

```bash
# macOS
brew install terraform

# Linux
wget https://releases.hashicorp.com/terraform/1.6.0/terraform_1.6.0_linux_amd64.zip
unzip terraform_1.6.0_linux_amd64.zip
sudo mv terraform /usr/local/bin/

# Verify
terraform version
```

#### Step 2: Create Terraform Configuration

```bash
mkdir terraform
cd terraform
```

Create: `terraform/providers.tf`

```terraform
terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  backend "s3" {
    bucket = "noveltracker-terraform-state"
    key    = "prod/terraform.tfstate"
    region = "us-east-1"
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "NovelTracker"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}
```

Create: `terraform/variables.tf`

```terraform
variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment name"
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be dev, staging, or prod."
  }
}

variable "instance_type" {
  description = "EC2 instance type"
  type        = string
  default     = "t3.small"
}

variable "db_password" {
  description = "Database password"
  type        = string
  sensitive   = true
}
```

Create: `terraform/vpc.tf`

```terraform
resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = "noveltracker-vpc"
  }
}

resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.${count.index}.0/24"
  availability_zone       = data.aws_availability_zones.available.names[count.index]
  map_public_ip_on_launch = true

  tags = {
    Name = "noveltracker-public-${count.index + 1}"
  }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "noveltracker-igw"
  }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name = "noveltracker-public-rt"
  }
}

resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

data "aws_availability_zones" "available" {
  state = "available"
}
```

Create: `terraform/ec2.tf`

```terraform
resource "aws_security_group" "server" {
  name        = "noveltracker-server"
  description = "Allow HTTP/HTTPS traffic"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "noveltracker-server-sg"
  }
}

data "aws_ami" "amazon_linux" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["amzn2-ami-hvm-*-x86_64-gp2"]
  }
}

resource "aws_instance" "server" {
  ami           = data.aws_ami.amazon_linux.id
  instance_type = var.instance_type
  subnet_id     = aws_subnet.public[0].id

  vpc_security_group_ids = [aws_security_group.server.id]

  user_data = templatefile("${path.module}/user-data.sh", {
    db_host     = aws_db_instance.postgres.address
    db_password = var.db_password
  })

  tags = {
    Name = "noveltracker-server"
  }
}
```

Create: `terraform/rds.tf`

```terraform
resource "aws_security_group" "db" {
  name        = "noveltracker-db"
  description = "Allow PostgreSQL traffic from server"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.server.id]
  }

  tags = {
    Name = "noveltracker-db-sg"
  }
}

resource "aws_db_subnet_group" "main" {
  name       = "noveltracker-db-subnet-group"
  subnet_ids = aws_subnet.public[*].id

  tags = {
    Name = "noveltracker-db-subnet-group"
  }
}

resource "aws_db_instance" "postgres" {
  identifier           = "noveltracker-${var.environment}"
  engine               = "postgres"
  engine_version       = "16.1"
  instance_class       = "db.t3.micro"
  allocated_storage    = 20
  storage_type         = "gp3"

  db_name  = "noveltracker"
  username = "dbadmin"
  password = var.db_password

  vpc_security_group_ids = [aws_security_group.db.id]
  db_subnet_group_name   = aws_db_subnet_group.main.name

  skip_final_snapshot = var.environment != "prod"

  backup_retention_period = var.environment == "prod" ? 7 : 1

  tags = {
    Name = "noveltracker-db"
  }
}
```

Create: `terraform/outputs.tf`

```terraform
output "server_public_ip" {
  description = "Public IP of EC2 server"
  value       = aws_instance.server.public_ip
}

output "db_endpoint" {
  description = "RDS endpoint"
  value       = aws_db_instance.postgres.endpoint
  sensitive   = true
}

output "vpc_id" {
  description = "VPC ID"
  value       = aws_vpc.main.id
}
```

#### Step 3: Initialize Terraform

```bash
cd terraform

# Download provider plugins
terraform init

# Output:
# Initializing the backend...
# Initializing provider plugins...
# - Installing hashicorp/aws v5.x.x...
# Terraform has been successfully initialized!
```

#### Step 4: Create Terraform Plan

```bash
# Preview changes
terraform plan -out=tfplan

# Output shows:
# Terraform will perform the following actions:
#
#   # aws_vpc.main will be created
#   + resource "aws_vpc" "main" {
#       + cidr_block = "10.0.0.0/16"
#       + id         = (known after apply)
#       ...
#   }
#
# Plan: 15 to add, 0 to change, 0 to destroy.
```

#### Step 5: Apply Changes

```bash
# Apply (create infrastructure)
terraform apply tfplan

# Or interactive:
terraform apply

# Type 'yes' to confirm

# Output:
# aws_vpc.main: Creating...
# aws_vpc.main: Creation complete after 2s [id=vpc-12345]
# ...
# Apply complete! Resources: 15 added, 0 changed, 0 destroyed.
#
# Outputs:
# server_public_ip = "54.123.45.67"
```

#### Step 6: Inspect State

```bash
# List resources
terraform state list

# Show specific resource
terraform state show aws_instance.server

# Output entire state
terraform show
```

### Terraform State Management

**What is state?**

State = Terraform's memory of what it created.

```
terraform.tfstate:
{
  "resources": [
    {
      "type": "aws_instance",
      "name": "server",
      "id": "i-1234567890abcdef",
      "attributes": {
        "ami": "ami-0c55b159cbfafe1f0",
        "public_ip": "54.123.45.67"
      }
    }
  ]
}
```

**Local state (default):**

```
terraform/
├── terraform.tfstate  ← Stored locally (BAD for teams)
```

**Remote state (best practice):**

```terraform
terraform {
  backend "s3" {
    bucket = "noveltracker-terraform-state"
    key    = "prod/terraform.tfstate"
    region = "us-east-1"

    dynamodb_table = "terraform-locks"  # Prevents concurrent applies
    encrypt        = true
  }
}
```

**Benefits:**

- ✅ Team can share state
- ✅ Locking prevents conflicts
- ✅ Encrypted at rest
- ✅ Versioned (S3 versioning)

### Terraform Modules

**Problem:** Duplicating code for staging + prod.

**Solution: Modules**

```
terraform/
├── modules/
│   └── noveltracker/
│       ├── main.tf
│       ├── variables.tf
│       └── outputs.tf
├── staging/
│   └── main.tf  (uses module)
└── prod/
    └── main.tf  (uses module)
```

**Module: `modules/noveltracker/main.tf`**

```terraform
resource "aws_vpc" "main" {
  cidr_block = var.vpc_cidr
}

resource "aws_instance" "server" {
  ami           = var.ami
  instance_type = var.instance_type
}

# ... rest of resources
```

**Module: `modules/noveltracker/variables.tf`**

```terraform
variable "environment" {
  type = string
}

variable "vpc_cidr" {
  type = string
}

variable "instance_type" {
  type = string
}
```

**Use in staging: `staging/main.tf`**

```terraform
module "noveltracker" {
  source = "../modules/noveltracker"

  environment   = "staging"
  vpc_cidr      = "10.1.0.0/16"
  instance_type = "t3.small"
}
```

**Use in prod: `prod/main.tf`**

```terraform
module "noveltracker" {
  source = "../modules/noveltracker"

  environment   = "prod"
  vpc_cidr      = "10.0.0.0/16"
  instance_type = "t3.medium"
}
```

One codebase, multiple environments!

### Terraform Best Practices

**1. Use remote state**

```terraform
backend "s3" { ... }
```

**2. Never commit secrets**

```bash
# .gitignore
*.tfstate
*.tfstate.backup
.terraform/
terraform.tfvars  # Contains secrets
```

**3. Use variables for everything that changes**

```terraform
# ❌ BAD
resource "aws_instance" "server" {
  instance_type = "t3.small"
}

# ✅ GOOD
resource "aws_instance" "server" {
  instance_type = var.instance_type
}
```

**4. Use data sources for existing resources**

```terraform
data "aws_ami" "latest" {
  most_recent = true
  owners      = ["amazon"]
}

resource "aws_instance" "server" {
  ami = data.aws_ami.latest.id  # Always uses latest AMI
}
```

**5. Use `terraform fmt` and `terraform validate`**

```bash
# Format code
terraform fmt

# Validate syntax
terraform validate
```

**6. Use workspaces for environments (alternative to modules)**

```bash
terraform workspace new staging
terraform workspace new prod

terraform workspace select staging
terraform apply  # Creates staging infrastructure

terraform workspace select prod
terraform apply  # Creates prod infrastructure
```

### Terraform in CI/CD

**GitHub Actions example:**

```yaml
name: Terraform

on:
  push:
    branches: [main]
    paths:
      - "terraform/**"

jobs:
  terraform:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4

      - name: Setup Terraform
        uses: hashicorp/setup-terraform@v3
        with:
          terraform_version: 1.6.0

      - name: Terraform Init
        run: terraform init
        working-directory: terraform
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.AWS_ACCESS_KEY_ID }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.AWS_SECRET_ACCESS_KEY }}

      - name: Terraform Plan
        run: terraform plan -out=tfplan
        working-directory: terraform

      - name: Terraform Apply
        if: github.ref == 'refs/heads/main'
        run: terraform apply -auto-approve tfplan
        working-directory: terraform
```

### Destroying Infrastructure

```bash
# Preview what will be destroyed
terraform plan -destroy

# Destroy everything
terraform destroy

# Type 'yes' to confirm
```

**Destroy specific resource:**

```bash
terraform destroy -target=aws_instance.server
```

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

### ELK Stack — Centralized Logging

#### What is Centralized Logging?

**Problem (Logs Scattered):**

```
Server 1: /var/log/app.log
Server 2: /var/log/app.log
Server 3: /var/log/app.log

To debug: SSH to 3 servers, grep each log file
```

**Solution (Centralized):**

```
Server 1 ──┐
Server 2 ──┼──→ Elasticsearch → Kibana (web UI)
Server 3 ──┘

Search all logs from one place
```

#### ELK Stack Components

**E = Elasticsearch** — stores and indexes logs

**L = Logstash** — processes and transforms logs (now mostly replaced by Filebeat)

**K = Kibana** — web UI for searching/visualizing logs

**F = Filebeat** — lightweight log shipper (runs on each server)

**Modern stack:** Elasticsearch + Filebeat + Kibana (EFK)

#### Hands-On: ELK for NovelTracker

**Step 1: Install ELK with Docker**

```yaml
# docker-compose-elk.yml
version: "3.8"

services:
  elasticsearch:
    image: elasticsearch:8.11.0
    environment:
      - discovery.type=single-node
      - xpack.security.enabled=false
    ports:
      - "9200:9200"
    volumes:
      - elasticsearch-data:/usr/share/elasticsearch/data

  kibana:
    image: kibana:8.11.0
    ports:
      - "5601:5601"
    environment:
      ELASTICSEARCH_HOSTS: http://elasticsearch:9200
    depends_on:
      - elasticsearch

  filebeat:
    image: elastic/filebeat:8.11.0
    user: root
    volumes:
      - ./filebeat.yml:/usr/share/filebeat/filebeat.yml:ro
      - /var/lib/docker/containers:/var/lib/docker/containers:ro
      - /var/run/docker.sock:/var/run/docker.sock:ro
    command: filebeat -e -strict.perms=false
    depends_on:
      - elasticsearch

volumes:
  elasticsearch-data:
```

**Step 2: Configure Filebeat**

```yaml
# filebeat.yml
filebeat.inputs:
  - type: container
    paths:
      - "/var/lib/docker/containers/*/*.log"

processors:
  - add_docker_metadata:
      host: "unix:///var/run/docker.sock"
  - decode_json_fields:
      fields: ["message"]
      target: ""

output.elasticsearch:
  hosts: ["elasticsearch:9200"]
  index: "noveltracker-%{+yyyy.MM.dd}"

setup.kibana:
  host: "kibana:5601"
```

**Step 3: Start ELK**

```bash
docker-compose -f docker-compose-elk.yml up -d

# Check Elasticsearch
curl http://localhost:9200

# Open Kibana
open http://localhost:5601
```

**Step 4: Search Logs in Kibana**

1. Open Kibana → Discover
2. Create index pattern: `noveltracker-*`
3. Search logs:
   - `message: "error"` — all errors
   - `container.name: "noveltracker-server"` — specific container
   - `http.status_code: 500` — 500 errors

#### Grafana Loki (Lightweight Alternative)

**Loki** = like Prometheus, but for logs (by Grafana)

**Loki vs ELK:**

| Feature        | **Loki**                  | **ELK**                      |
| -------------- | ------------------------- | ---------------------------- |
| Resource usage | Low                       | High                         |
| Index          | Labels only               | Full-text                    |
| Query language | LogQL (like PromQL)       | Lucene                       |
| Best for       | Kubernetes, low resources | Complex queries, large scale |

**Install Loki:**

```yaml
services:
  loki:
    image: grafana/loki:2.9.0
    ports:
      - "3100:3100"

  promtail:
    image: grafana/promtail:2.9.0
    volumes:
      - /var/log:/var/log
    command: -config.file=/etc/promtail/config.yml

  grafana:
    image: grafana/grafana:latest
    ports:
      - "3000:3000"
```

Add Loki as data source in Grafana → query logs with LogQL.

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

### Microservices Deep Dive

#### Microservices Communication Patterns

**1. Synchronous (Request-Response)**

**REST API:**

```
Client → Auth Service (GET /verify-token)
       ← {valid: true, userId: 123}

Client → Novel Service (GET /novels?userId=123)
       ← [{novel1}, {novel2}]
```

**Problem:** Services are coupled (if Auth is down, Novel service can't verify users).

**gRPC (faster than REST):**

```protobuf
// novel.proto
service NovelService {
  rpc GetNovel(GetNovelRequest) returns (Novel);
  rpc CreateNovel(CreateNovelRequest) returns (Novel);
}

message Novel {
  string id = 1;
  string author = 2;
  string title = 3;
}
```

**Node.js client:**

```javascript
import { NovelServiceClient } from "./generated/novel_grpc_pb";

const client = new NovelServiceClient("novel-service:50051");
const novel = await client.getNovel({ id: "123" });
```

**2. Asynchronous (Event-Driven)**

**Message Queue (RabbitMQ):**

```
Novel Service publishes: novel.created
                ↓
        [RabbitMQ Queue]
                ↓
Email Service subscribes → sends welcome email
Search Service subscribes → indexes novel
Analytics Service subscribes → tracks event
```

**Benefits:**

- ✅ Services decoupled (Email down? Novel creation still works)
- ✅ Multiple consumers can react to one event
- ✅ Retry logic built-in

**Example:**

```javascript
// Novel Service (publisher)
import amqp from "amqplib";

async function publishNovelCreated(novel) {
  const connection = await amqp.connect("amqp://rabbitmq");
  const channel = await connection.createChannel();
  await channel.assertExchange("novels", "topic");

  channel.publish("novels", "novel.created", Buffer.from(JSON.stringify(novel)));
  console.log("Published: novel.created", novel.id);
}

// Email Service (subscriber)
async function subscribeNovelCreated() {
  const connection = await amqp.connect("amqp://rabbitmq");
  const channel = await connection.createChannel();
  await channel.assertExchange("novels", "topic");

  const q = await channel.assertQueue("", { exclusive: true });
  await channel.bindQueue(q.queue, "novels", "novel.created");

  channel.consume(q.queue, (msg) => {
    const novel = JSON.parse(msg.content.toString());
    console.log("Sending email for novel:", novel.id);
    sendEmail(novel.author, `Your novel "${novel.title}" was created!`);
    channel.ack(msg);
  });
}
```

**3. API Gateway Pattern**

**Problem:** Client needs to call multiple services.

```
Mobile App → Auth Service
          → Novel Service
          → Comment Service
          → User Service
```

**Solution:** API Gateway (single entry point).

```
Mobile App → API Gateway → Auth Service
                        → Novel Service
                        → Comment Service
                        → User Service
```

**Example (Express Gateway):**

```javascript
// api-gateway/src/index.js
import express from "express";
import axios from "axios";

const app = express();

// Route to Auth Service
app.post("/api/login", async (req, res) => {
  const response = await axios.post("http://auth-service:3000/login", req.body);
  res.json(response.data);
});

// Route to Novel Service
app.get("/api/novels", async (req, res) => {
  const response = await axios.get("http://novel-service:3000/novels", {
    headers: { Authorization: req.headers.authorization },
  });
  res.json(response.data);
});

// Aggregation: Get novel + comments in one call
app.get("/api/novels/:id/full", async (req, res) => {
  const [novel, comments] = await Promise.all([
    axios.get(`http://novel-service:3000/novels/${req.params.id}`),
    axios.get(`http://comment-service:3000/comments?novelId=${req.params.id}`),
  ]);

  res.json({
    ...novel.data,
    comments: comments.data,
  });
});

app.listen(8080);
```

**Benefits:**

- ✅ Client makes one call instead of many
- ✅ Gateway handles authentication
- ✅ Gateway can aggregate data
- ✅ Hides internal service structure

#### Service Discovery

**Problem:** Services need to find each other.

```
Novel Service needs to call Auth Service.
Where is Auth Service? http://auth:3000? http://10.0.1.5:3000?
```

**Solution 1: Hard-coded URLs (simple, not scalable)**

```javascript
const AUTH_SERVICE_URL = "http://auth-service:3000";
```

**Solution 2: Service Registry (Consul, Eureka)**

```javascript
import consul from "consul";

const client = consul();

// Auth Service registers itself
await client.agent.service.register({
  name: "auth-service",
  address: "10.0.1.5",
  port: 3000,
  check: {
    http: "http://10.0.1.5:3000/health",
    interval: "10s",
  },
});

// Novel Service discovers Auth Service
const services = await client.health.service("auth-service");
const authUrl = `http://${services[0].Service.Address}:${services[0].Service.Port}`;
```

**Solution 3: Kubernetes DNS (easiest in k8s)**

```javascript
// In Kubernetes, services have DNS names automatically
const AUTH_SERVICE_URL = "http://auth-service.default.svc.cluster.local:3000";

// Or short form:
const AUTH_SERVICE_URL = "http://auth-service:3000";
```

#### Data Management in Microservices

**Problem:** Each service has its own database. How to query data across services?

**Anti-pattern: Shared Database**

```
❌ BAD:
Auth Service  ──┐
Novel Service ──┼──→ Shared PostgreSQL
User Service  ──┘

(Tight coupling, no independence)
```

**Pattern 1: Database per Service**

```
✅ GOOD:
Auth Service   → PostgreSQL (users table)
Novel Service  → PostgreSQL (novels table)
Search Service → Elasticsearch (novel index)
```

**Pattern 2: API Composition**

```
Client asks: "Get novel + author details"

API Gateway:
  1. GET /novels/123 from Novel Service → {authorId: 456, title: "Solaris"}
  2. GET /users/456 from User Service → {name: "Stanisław Lem"}
  3. Merge and return
```

**Pattern 3: CQRS (Command Query Responsibility Segregation)**

```
Write side:
  Novel Service → PostgreSQL (write to novels table)
                → Publishes: novel.created event

Read side:
  Read Service subscribes to novel.created
             → Builds optimized read model
             → Stores in Elasticsearch (for search)
             → Stores in Redis (for cache)

Client queries Read Service (fast, optimized views)
Client writes to Novel Service (commands)
```

**Pattern 4: Saga Pattern (Distributed Transactions)**

**Problem:** Create order across multiple services.

```
1. Order Service: Create order
2. Payment Service: Charge card
3. Inventory Service: Reserve items
4. Shipping Service: Schedule delivery

If step 3 fails, need to undo steps 1-2
```

**Solution: Choreography Saga (events)**

```javascript
// Order Service
async function createOrder(order) {
  await db.orders.insert(order);
  await publishEvent("order.created", order);
}

// Payment Service
onEvent("order.created", async (order) => {
  try {
    await chargeCard(order.amount);
    await publishEvent("payment.succeeded", order);
  } catch (error) {
    await publishEvent("payment.failed", order);
  }
});

// Order Service (compensating transaction)
onEvent("payment.failed", async (order) => {
  await db.orders.update(order.id, { status: "cancelled" });
  await publishEvent("order.cancelled", order);
});
```

#### Service Mesh (Istio, Linkerd)

**Problem:** Cross-cutting concerns in every service.

```
Every service needs:
- Retry logic
- Circuit breaker
- Load balancing
- Monitoring
- Security (mTLS)

Duplicated in every service!
```

**Solution: Service Mesh (sidecar proxy)**

```
┌──────────────┐       ┌──────────────┐
│Novel Service │       │Auth Service  │
│    App       │       │    App       │
│      ↕       │       │      ↕       │
│  Envoy Proxy │←──────│  Envoy Proxy │
└──────────────┘       └──────────────┘

Envoy handles:
- Retries
- Circuit breaking
- Load balancing
- mTLS encryption
- Telemetry
```

**Istio Example:**

```yaml
# k8s/novel-service.yaml
apiVersion: v1
kind: Service
metadata:
  name: novel-service
spec:
  selector:
    app: novel-service
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: novel-service
spec:
  replicas: 3
  template:
    metadata:
      labels:
        app: novel-service
    spec:
      containers:
        - name: app
          image: novel-service:latest
          ports:
            - containerPort: 3000
      # Istio automatically injects sidecar proxy
```

**Retry policy (no code change!):**

```yaml
# istio/retry-policy.yaml
apiVersion: networking.istio.io/v1beta1
kind: VirtualService
metadata:
  name: novel-service
spec:
  hosts:
    - novel-service
  http:
    - retries:
        attempts: 3
        perTryTimeout: 2s
        retryOn: 5xx,reset,connect-failure
```

**Circuit breaker:**

```yaml
# istio/circuit-breaker.yaml
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: novel-service
spec:
  host: novel-service
  trafficPolicy:
    outlierDetection:
      consecutive5xxErrors: 5
      interval: 30s
      baseEjectionTime: 30s
```

#### Hands-On: Split NovelTracker into Microservices

**Step 1: Identify Service Boundaries**

```
Monolith:
  /api/auth/login
  /api/auth/register
  /api/novels (CRUD)
  /api/users/:id

Microservices:
  Auth Service: /login, /register, /verify-token
  Novel Service: /novels (CRUD)
  User Service: /users/:id
```

**Step 2: Extract Auth Service**

Create: `services/auth-service/`

```javascript
// services/auth-service/src/index.js
import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import pg from "pg";

const app = express();
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

app.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await db.query("SELECT * FROM users WHERE email = $1", [email]);

  if (!user.rows[0]) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const valid = await bcrypt.compare(password, user.rows[0].password_hash);
  if (!valid) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = jwt.sign({ userId: user.rows[0].id }, process.env.JWT_SECRET);
  res.json({ token });
});

app.post("/verify-token", async (req, res) => {
  try {
    const decoded = jwt.verify(req.body.token, process.env.JWT_SECRET);
    res.json({ valid: true, userId: decoded.userId });
  } catch {
    res.json({ valid: false });
  }
});

app.listen(3001);
```

**Step 3: Extract Novel Service**

Create: `services/novel-service/`

```javascript
// services/novel-service/src/index.js
import express from "express";
import pg from "pg";
import axios from "axios";

const app = express();
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Middleware: Verify token with Auth Service
async function authenticate(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) {
    return res.status(401).json({ error: "No token" });
  }

  const response = await axios.post("http://auth-service:3001/verify-token", { token });
  if (!response.data.valid) {
    return res.status(401).json({ error: "Invalid token" });
  }

  req.userId = response.data.userId;
  next();
}

app.get("/novels", authenticate, async (req, res) => {
  const novels = await db.query("SELECT * FROM novels WHERE user_id = $1", [req.userId]);
  res.json(novels.rows);
});

app.post("/novels", authenticate, async (req, res) => {
  const { author, title, year } = req.body;
  const result = await db.query("INSERT INTO novels (user_id, author, polish_title, year_published) VALUES ($1, $2, $3, $4) RETURNING *", [
    req.userId,
    author,
    title,
    year,
  ]);

  // Publish event (async)
  await publishEvent("novel.created", result.rows[0]);

  res.json(result.rows[0]);
});

app.listen(3002);
```

**Step 4: Create API Gateway**

```javascript
// services/api-gateway/src/index.js
import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";

const app = express();

// Proxy to Auth Service
app.use(
  "/api/auth",
  createProxyMiddleware({
    target: "http://auth-service:3001",
    pathRewrite: { "^/api/auth": "" },
  }),
);

// Proxy to Novel Service
app.use(
  "/api/novels",
  createProxyMiddleware({
    target: "http://novel-service:3002",
    pathRewrite: { "^/api/novels": "/novels" },
  }),
);

app.listen(8080);
console.log("API Gateway running on :8080");
```

**Step 5: Docker Compose for Local Dev**

```yaml
# docker-compose.yml
version: "3.8"

services:
  auth-service:
    build: ./services/auth-service
    environment:
      DATABASE_URL: postgresql://postgres:postgres@db:5432/auth
      JWT_SECRET: secret
    ports:
      - "3001:3001"

  novel-service:
    build: ./services/novel-service
    environment:
      DATABASE_URL: postgresql://postgres:postgres@db:5432/novels
    ports:
      - "3002:3002"

  api-gateway:
    build: ./services/api-gateway
    ports:
      - "8080:8080"
    depends_on:
      - auth-service
      - novel-service

  db:
    image: postgres:16
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
```

**Step 6: Run**

```bash
docker-compose up

# Test:
curl -X POST http://localhost:8080/api/auth/login \
  -d '{"email":"test@example.com","password":"pass123"}'

curl -X GET http://localhost:8080/api/novels \
  -H "Authorization: Bearer <token>"
```

#### Microservices Challenges & Solutions

| Challenge                                               | Solution                                          |
| ------------------------------------------------------- | ------------------------------------------------- |
| **Distributed tracing** (track request across services) | OpenTelemetry, Jaeger, Zipkin                     |
| **Centralized logging** (logs from 10+ services)        | ELK Stack (Elasticsearch, Logstash, Kibana)       |
| **Service versioning** (breaking changes)               | API versioning, feature flags                     |
| **Testing** (integration tests across services)         | Contract testing (Pact), Docker Compose for local |
| **Data consistency** (eventual consistency)             | Saga pattern, event sourcing                      |
| **Performance** (network latency)                       | gRPC instead of REST, caching                     |
| **Security** (service-to-service auth)                  | mTLS, service mesh, JWT                           |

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

## Phase 16B: Message Brokers & Object Storage — Kafka, RabbitMQ, AWS S3

---

> **⚠️ NOTE FOR NOVELTRACKER:** This phase covers technologies **not needed** for NovelTracker's current scope (a simple novel tracking app). However, they're essential to learn for real-world distributed systems, event-driven architectures, and cloud applications. Consider this phase **educational** — you won't implement these in NovelTracker unless it scales significantly.

### NovelTracker Context: Do You Need This?

Before diving into the technical details, let's address three critical questions about these technologies in the context of your NovelTracker application.

#### What Do Kafka and RabbitMQ Actually Do?

**In plain English:**

**Message brokers let different parts of your application communicate without waiting for each other.**

**Real-world analogy:**

```
WITHOUT message broker:
You call a pizza place → wait on hold → place order → wait for confirmation → hang up
(You're blocked until the whole conversation finishes)

WITH message broker (like RabbitMQ/Kafka):
You text your pizza order → go back to your movie
The pizza place processes when ready → texts you confirmation later
(You continue immediately; they process asynchronously)
```

**What Kafka does:**

Kafka is an **event log** — a permanent record of everything that happens in your app.

```
User signs up → Kafka records: "UserSignedUp at 2PM"
User creates novel → Kafka records: "NovelCreated: Solaris by Lem"

Multiple services can read this log:
- Analytics: count daily signups
- Email service: send welcome emails
- Recommendations: build user profile
- Audit: compliance logs

Days later, you can replay the log to rebuild data
```

**What RabbitMQ does:**

RabbitMQ is a **task queue** — a to-do list for background workers.

```
User uploads profile picture → RabbitMQ: "Task: Resize image to 200x200"
Worker picks up task → resizes image → marks task complete → task deleted

Multiple workers share the queue:
- Worker 1: processing image #1
- Worker 2: processing image #2
- Worker 3: processing image #3

Tasks are deleted after completion (not kept forever like Kafka)
```

**Key difference:**

|                       | **RabbitMQ**                | **Kafka**                            |
| --------------------- | --------------------------- | ------------------------------------ |
| **Purpose**           | Process tasks               | Record events                        |
| **After consumption** | Message deleted             | Message kept (days/weeks)            |
| **Example**           | "Send this email" (do once) | "User bought X" (many services care) |

#### Why NovelTracker Doesn't Need Message Brokers (Yet)

**Your current NovelTracker architecture:**

```
Browser → Express API → PostgreSQL
   ↓
Everything happens in one request-response cycle
User clicks "Create Novel" → waits 100ms → sees "Success!"
```

**This is perfectly fine because:**

1. **Small user base** — not handling millions of requests/second
2. **Simple operations** — creating a novel is one database INSERT (fast!)
3. **No background jobs** — you're not resizing images, sending emails, or processing payments
4. **Single service** — one Express app does everything (monolith, not microservices)
5. **No event-driven needs** — you don't need analytics, audit logs, or event replay

**When you WOULD need a message broker:**

| Scenario                | Why you'd need it                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| **Email notifications** | User creates novel → queue email task → return immediately → worker sends email in background |
| **Image processing**    | User uploads cover → queue resize task → show "Processing..." → worker resizes → updates URL  |
| **High traffic**        | 1000 novels/second → broker buffers requests → workers process at their own pace              |
| **Microservices**       | Separate services (users, novels, recommendations) → communicate via events                   |
| **Analytics**           | Track every action → Kafka streams events → analytics pipeline processes                      |
| **Audit trail**         | Legal requirement to log every change → Kafka keeps permanent record                          |

**NovelTracker's current scale:**

- **Users:** You (maybe 10 friends/family testing)
- **Traffic:** A few requests per minute
- **Operations:** Simple CRUD (Create, Read, Update, Delete)
- **Background work:** None

**Verdict:** Adding Kafka/RabbitMQ would be **massive overengineering** — like buying a Boeing 747 to fly to the grocery store. Your Honda Civic (Express + PostgreSQL) works perfectly.

#### If You DID Want to Implement Them (Hypothetical)

**Scenario 1: Add Email Notifications with RabbitMQ**

**Goal:** Send email when a novel is created, without slowing down the API.

**Current flow (synchronous):**

```javascript
router.post("/novels", async (req, res) => {
  const novel = await createNovelInDB(data);
  await sendEmail("admin@noveltracker.com", "New novel created"); // 2 seconds!
  res.status(201).json(novel); // User waits 2 seconds
});
```

**New flow (async with RabbitMQ):**

```javascript
router.post("/novels", async (req, res) => {
  const novel = await createNovelInDB(data);
  await queueEmail("admin@noveltracker.com", "New novel created"); // <10ms
  res.status(201).json(novel); // User waits 100ms, not 2 seconds!
});

// Separate worker process:
// worker.js runs in the background, picks up email tasks from queue
```

**Steps to implement:**

1. **Install RabbitMQ:**

   ```bash
   docker run -d --name rabbitmq -p 5672:5672 rabbitmq:3-management
   npm install --workspace app/server amqplib
   ```

2. **Create producer** (`app/server/src/queue/producer.js`) — see Hands-On Task 1 above

3. **Create consumer** (`app/server/src/queue/consumer.js`) — runs as a separate process

4. **Modify novels route** to call `queueEmail()` instead of `sendEmail()`

5. **Start worker:** `node app/server/src/queue/consumer.js` (keep running 24/7)

**When you'd actually do this:**

- You add a "notify me when new novels are added" feature
- You have 100+ users who opted in
- Sending 100 emails takes 30 seconds
- Users shouldn't wait 30 seconds to see "Novel created!"

---

**Scenario 2: Add Analytics with Kafka**

**Goal:** Track every action (novel created, viewed, edited) for analytics, without changing your API.

**Current flow:**

```javascript
router.post("/novels", async (req, res) => {
  const novel = await createNovelInDB(data);
  res.status(201).json(novel);
  // No tracking at all
});
```

**New flow (Kafka events):**

```javascript
router.post("/novels", async (req, res) => {
  const novel = await createNovelInDB(data);

  // Publish event (non-blocking, <5ms)
  await publishEvent("novel-events", {
    type: "novel.created",
    novelId: novel.id,
    author: novel.author,
    timestamp: new Date(),
  });

  res.status(201).json(novel);
});

// Separate consumers read the events:
// - analytics-consumer.js: sends to Google Analytics
// - email-consumer.js: sends notifications
// - backup-consumer.js: writes to data warehouse
```

**Steps to implement:**

1. **Install Kafka:**

   ```bash
   # Docker Compose with Kafka + ZooKeeper (see Hands-On Task 2 above)
   docker-compose -f kafka/docker-compose.yml up -d
   npm install --workspace app/server kafkajs
   ```

2. **Create producer** (`app/server/src/kafka/producer.js`) — publishes events

3. **Create consumers** (one per service that cares about events):
   - `analytics-consumer.js` — tracks metrics
   - `notification-consumer.js` — sends emails
   - `audit-consumer.js` — compliance logs

4. **Modify every route** to publish events after actions

5. **Start all consumers** (each runs as a separate process)

**When you'd actually do this:**

- NovelTracker grows to 1000+ users
- You want to know: most popular genres, peak usage times, conversion funnels
- You add recommendations: "Users who liked Solaris also liked..."
- You need audit logs for GDPR compliance
- You split NovelTracker into microservices (user service, novel service, search service)

---

**Scenario 3: Handle Image Uploads with RabbitMQ + S3**

**Goal:** Users upload book covers → resize them → store in S3 (all in background).

**Current flow (blocking):**

```javascript
router.post("/upload", upload.single("cover"), async (req, res) => {
  const resized = await sharp(req.file.buffer).resize(400, 600).toBuffer(); // 2 seconds
  const url = await uploadToS3(resized, key); // 1 second
  res.json({ url }); // User waits 3 seconds
});
```

**New flow (async with RabbitMQ):**

```javascript
router.post("/upload", upload.single("cover"), async (req, res) => {
  // Save original to temp S3 location
  const tempUrl = await uploadToS3(req.file.buffer, `temp/${key}`); // 500ms

  // Queue resize task
  await queueImageResize(tempUrl, key); // <10ms

  res.json({ status: "processing", tempUrl }); // User waits 510ms
  // Frontend polls /api/upload/status/:key to check if done
});

// Worker processes the queue:
// 1. Download from temp location
// 2. Resize image
// 3. Upload to final location
// 4. Update database: novel.picture_url = finalUrl
```

**When you'd actually do this:**

- Users upload huge 10MB images
- You want thumbnails (200x200) and previews (800x1200)
- Processing takes 5-10 seconds per image
- You don't want users waiting that long

---

**Bottom Line for NovelTracker:**

| Technology   | Current need          | Future need (at scale)                                      |
| ------------ | --------------------- | ----------------------------------------------------------- |
| **RabbitMQ** | ❌ No background jobs | ✅ When you add emails, image processing, or PDF generation |
| **Kafka**    | ❌ No event tracking  | ✅ When you need analytics, audit logs, or microservices    |
| **AWS S3**   | ⚠️ Optional now       | ✅ When users upload covers (better than local disk)        |

**Learn these technologies** (that's why this phase exists), but **don't implement them in NovelTracker** unless you hit the scale/complexity where they're justified. Right now, your simple Express + PostgreSQL stack is the right tool for the job.

---

### Core Concepts

#### What are Message Brokers?

A **message broker** is middleware that enables applications to communicate asynchronously by sending messages.

**Without a message broker (direct communication):**

```
User Service → calls → Email Service (synchronous)
   ↓
If Email Service is down, User Service fails
```

**With a message broker:**

```
User Service → sends message → Broker → Email Service
   ↓
User Service continues immediately
Email Service processes when ready
```

**Key benefits:**

- **Decoupling** — services don't need to know about each other
- **Reliability** — messages persist if consumer is down
- **Scalability** — multiple consumers can process messages in parallel
- **Buffering** — broker handles traffic spikes

**Common use cases:**

- **Async processing** — user uploads photo → resize in background
- **Event streaming** — track user clicks, process analytics
- **Task queues** — send emails, generate reports
- **Microservices communication** — services talk via events

#### Kafka vs RabbitMQ

| Feature         | **Kafka**                                  | **RabbitMQ**                                |
| --------------- | ------------------------------------------ | ------------------------------------------- |
| **Type**        | Event streaming platform                   | Traditional message broker                  |
| **Model**       | Publish-subscribe (topics)                 | Queue + pub/sub (exchanges)                 |
| **Persistence** | Messages stored on disk (days/weeks)       | Messages deleted after consumption          |
| **Throughput**  | Very high (millions/sec)                   | Moderate (thousands/sec)                    |
| **Use case**    | Event sourcing, log aggregation, analytics | Task queues, RPC, work distribution         |
| **Ordering**    | Guaranteed per partition                   | Guaranteed per queue                        |
| **Complexity**  | Higher (needs ZooKeeper/KRaft)             | Lower (simpler setup)                       |
| **Best for**    | Real-time data pipelines, event logs       | Background jobs, microservice communication |

**Simple rule:**

- **RabbitMQ** — when you need a traditional queue (send task → worker processes → done)
- **Kafka** — when you need event streaming (many consumers read the same events, replay history)

#### Apache Kafka

**Kafka** is a distributed event streaming platform for high-throughput, fault-tolerant messaging.

**Key concepts:**

**1. Topic** — a category/feed name where messages are published.

```
Topic: "user-signups"
Topic: "payment-events"
Topic: "click-stream"
```

**2. Producer** — application that publishes messages to a topic.

```javascript
producer.send({
  topic: "user-signups",
  messages: [{ key: "user123", value: JSON.stringify({ email: "user@example.com" }) }],
});
```

**3. Consumer** — application that reads messages from a topic.

```javascript
consumer.subscribe({ topics: ["user-signups"] });
consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    console.log("New user:", message.value.toString());
  },
});
```

**4. Partition** — topics are split into partitions for parallelism.

```
Topic: "orders"
├── Partition 0: orders 1, 4, 7...
├── Partition 1: orders 2, 5, 8...
└── Partition 2: orders 3, 6, 9...
```

Each partition is ordered, but different partitions are independent.

**5. Consumer Group** — multiple consumers work together to process a topic.

```
Consumer Group "email-senders"
├── Consumer A: reads Partition 0
├── Consumer B: reads Partition 1
└── Consumer C: reads Partition 2
```

**6. Offset** — position in a partition (like a bookmark).

```
Partition 0:
[msg 0] [msg 1] [msg 2] [msg 3] [msg 4]
                          ↑
                    Consumer offset = 3
```

Consumers track offsets so they can resume after a crash.

**Why Kafka is powerful:**

- **Replay** — rewind offset to reprocess old events
- **Multiple consumers** — analytics, email, notifications all read same events
- **Durability** — messages stored for days/weeks
- **Scalability** — add more partitions/consumers

**Example architecture:**

```
User clicks "Buy" → Producer → Kafka Topic: "purchases"
                                       ↓
                        ┌──────────────┼──────────────┐
                        ↓              ↓              ↓
                  Analytics      Inventory      Email Service
                  Consumer       Consumer       Consumer
```

#### Avro and Schema Registry

> This is an optional example about how separate programs share information.
> NovelTracker doesn't use Kafka, Avro, or Schema Registry today.

Imagine adding _Bieguni_ by Olga Tokarczuk. In a larger version of NovelTracker,
one program could send a message saying "A novel was added," and another could
read it to count how many novels were added today. How does the second program
know which part of the message is the author's name and which is the title?

Think of the message as a filled-in form:

- **Kafka** keeps the completed form so other programs can read it.
- **Avro** is a way to define the blank form and pack the answers in a compact
  format. The blank form is called a **schema**. It lists the fields, such as
  author and title, and says what kind of answer belongs in each one.
- **Schema Registry** is a shared filing cabinet for the blank forms. It keeps
  old and new layouts and gives each layout a reference number, the **schema
  ID**. The message can carry that number so the reader can look up the exact
  form that was used. The registry stores the layouts, not the novels or messages.

**What if the form changes?** Suppose the old form asks for author and title,
and the new form also asks for a description. When the new program reads an
old message, it can use "no description provided" if that is the agreed
fallback. That's **backward compatibility**: the new program can still make
sense of old messages. Schema Registry can check for problems like a new
required field with no fallback before accepting a changed form.

<details>
<summary>Optional: What does the Avro schema look like?</summary>

Here's the blank form in **JSON**, a way to write structured information as
text. `NovelCreated` means "a novel was added," and `string` means text. The
schema is written in JSON; the filled-in message usually travels as compact
binary data when using Avro with Kafka.

```json
{
  "type": "record",
  "name": "NovelCreated",
  "namespace": "noveltracker.events",
  "fields": [
    { "name": "author", "type": "string" },
    { "name": "polishTitle", "type": "string" }
  ]
}
```

To add the description box, the new schema can include this field. Here `null`
means "no value" and is used when an older message has no description field.

```json
{ "name": "description", "type": ["null", "string"], "default": null }
```

Confluent Schema Registry's default `BACKWARD` check compares the new form only
with the previous version. `BACKWARD_TRANSITIVE` checks against every earlier
version, which is useful if you need to read the whole history of messages.

Further reading: [Apache Avro schema resolution](https://avro.apache.org/docs/current/specification/#schema-resolution)
and [Confluent schema compatibility](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html).

</details>

#### RabbitMQ

**RabbitMQ** is a traditional message broker implementing AMQP (Advanced Message Queuing Protocol).

**Key concepts:**

**1. Queue** — a buffer that stores messages.

```
Queue: "email-tasks"
[send-welcome] [send-receipt] [send-newsletter]
```

**2. Producer** — application that sends messages to a queue.

```javascript
channel.sendToQueue(
  "email-tasks",
  Buffer.from(
    JSON.stringify({
      to: "user@example.com",
      subject: "Welcome!",
      body: "Thanks for signing up",
    }),
  ),
);
```

**3. Consumer** — application that processes messages from a queue.

```javascript
channel.consume("email-tasks", (msg) => {
  const task = JSON.parse(msg.content.toString());
  console.log("Sending email to:", task.to);
  // Send email...
  channel.ack(msg); // Acknowledge: task done
});
```

**4. Exchange** — routes messages to queues based on rules.

```
Producer → Exchange (fanout) → Queue A
                             → Queue B
                             → Queue C
```

**Exchange types:**

- **Direct** — route by exact routing key
- **Topic** — route by pattern (`user.*.created`)
- **Fanout** — broadcast to all queues
- **Headers** — route by message headers

**5. Acknowledgments** — consumer tells broker "I processed this".

```javascript
channel.ack(msg); // Success
channel.nack(msg, false, true); // Failed, requeue
```

**Why RabbitMQ is useful:**

- **Work distribution** — 10 workers pull from one queue
- **Retries** — failed messages requeue automatically
- **Dead letter queues** — failed messages go to error queue
- **Priority queues** — urgent tasks processed first

**Example architecture:**

```
User uploads image → Producer → RabbitMQ Queue: "image-tasks"
                                       ↓
                        ┌──────────────┼──────────────┐
                        ↓              ↓              ↓
                  Worker 1       Worker 2       Worker 3
                  (resize)       (resize)       (resize)
```

#### AWS S3 (Simple Storage Service)

**S3** is object storage for the cloud — like Dropbox for applications.

**What is object storage?**

- Store files (objects) with unique keys
- Unlimited capacity
- Access via HTTP (no mounting like a disk)
- Highly durable (99.999999999% — "11 nines")

**Key concepts:**

**1. Bucket** — a container for objects (like a folder).

```
Bucket: "noveltracker-images"
├── covers/solaris.jpg
├── covers/dune.jpg
└── user-photos/user123.png
```

Bucket names are globally unique across all AWS.

**2. Object** — a file with metadata.

```
Key: covers/solaris.jpg
Size: 1.2 MB
Content-Type: image/jpeg
Metadata: { "author": "Stanisław Lem" }
```

**3. Key** — unique identifier (like a file path).

```
user-photos/user123/profile.png
backups/2026-11-25/database.sql.gz
logs/2026/11/25/app.log
```

**4. Presigned URLs** — temporary URLs for uploads/downloads.

```
https://noveltracker.s3.amazonaws.com/covers/solaris.jpg?
  X-Amz-Signature=abc123...&
  X-Amz-Expires=3600
```

Valid for 1 hour, then expires.

**5. Storage classes** — trade cost for access speed.

| Class                       | Use case                | Cost | Retrieval time |
| --------------------------- | ----------------------- | ---- | -------------- |
| **S3 Standard**             | Frequently accessed     | $$$  | Instant        |
| **S3 Intelligent-Tiering**  | Unknown access patterns | $$   | Instant        |
| **S3 Glacier**              | Archival (backups)      | $    | Hours          |
| **S3 Glacier Deep Archive** | Long-term archival      | ¢    | 12 hours       |

**Common use cases:**

- **Static website hosting** — serve HTML/CSS/JS
- **User uploads** — profile pictures, documents
- **Backups** — database dumps, logs
- **Data lakes** — store massive datasets for analytics
- **CDN origin** — CloudFront fetches from S3

**Why S3 is better than local storage:**

- **Scalability** — no disk space limits
- **Durability** — files replicated across multiple data centers
- **Availability** — 99.99% uptime SLA
- **Cost** — $0.023/GB/month (much cheaper than EC2 disk)
- **Integration** — works with Lambda, CloudFront, Athena, etc.

**Example architecture:**

```
User uploads profile picture
       ↓
Frontend → Backend (Express)
       ↓
Backend uploads to S3
       ↓
S3 returns URL: https://bucket.s3.amazonaws.com/profiles/user123.jpg
       ↓
Backend saves URL in PostgreSQL
       ↓
Frontend displays image from S3 URL
```

### Hands-On Task 1: RabbitMQ — Task Queue

**Scenario:** Simulate a background email service. User signs up → task is queued → worker sends email.

#### Step 1: Install RabbitMQ

```bash
# macOS
brew install rabbitmq
brew services start rabbitmq

# Or Docker
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3-management

# Access management UI: http://localhost:15672
# Default login: guest/guest
```

#### Step 2: Install Client Library

```bash
npm install --workspace app/server amqplib
```

#### Step 3: Create Producer (Queue Tasks)

Create: `app/server/src/queue/producer.js`

```javascript
import amqp from "amqplib";

const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://localhost";
const QUEUE_NAME = "email-tasks";

export async function queueEmail(to, subject, body) {
  const connection = await amqp.connect(RABBITMQ_URL);
  const channel = await connection.createChannel();

  // Ensure queue exists
  await channel.assertQueue(QUEUE_NAME, { durable: true });

  const message = JSON.stringify({ to, subject, body, timestamp: new Date() });

  channel.sendToQueue(QUEUE_NAME, Buffer.from(message), {
    persistent: true, // Survive broker restart
  });

  console.log(`[Producer] Queued email to ${to}`);

  setTimeout(() => {
    connection.close();
  }, 500);
}
```

#### Step 4: Create Consumer (Process Tasks)

Create: `app/server/src/queue/consumer.js`

```javascript
import amqp from "amqplib";

const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://localhost";
const QUEUE_NAME = "email-tasks";

async function startWorker() {
  const connection = await amqp.connect(RABBITMQ_URL);
  const channel = await connection.createChannel();

  await channel.assertQueue(QUEUE_NAME, { durable: true });
  channel.prefetch(1); // Process one at a time

  console.log("[Consumer] Waiting for email tasks...");

  channel.consume(QUEUE_NAME, (msg) => {
    const task = JSON.parse(msg.content.toString());

    console.log(`[Consumer] Processing email to ${task.to}`);

    // Simulate sending email (replace with real email service)
    setTimeout(() => {
      console.log(`[Consumer] Email sent to ${task.to}: "${task.subject}"`);
      channel.ack(msg); // Acknowledge: task done
    }, 2000);
  });
}

startWorker().catch(console.error);
```

#### Step 5: Integrate with API

Modify: `app/server/src/routes/novels.js`

```javascript
import { queueEmail } from "../queue/producer.js";

// After creating a novel:
router.post("/novels", async (req, res) => {
  // ... existing code ...

  // Queue email notification (non-blocking!)
  await queueEmail("admin@noveltracker.com", "New Novel Added", `A new novel was added: ${novel.polish_title} by ${novel.author}`);

  res.status(201).json(novel);
});
```

#### Step 6: Test

```bash
# Terminal 1: Start worker
node app/server/src/queue/consumer.js

# Terminal 2: Start server
npm run dev:server

# Terminal 3: Create a novel
curl -X POST http://localhost:3000/api/novels \
  -H "Content-Type: application/json" \
  -d '{"author":"Test","polishTitle":"Test","originalTitle":"Test","yearPublished":2000,"genres":["Fiction"]}'

# Watch Terminal 1: worker processes the email task
```

### Hands-On Task 2: Kafka — Event Streaming

**Scenario:** Track novel creation events. Multiple consumers (analytics, notifications) read the same stream.

#### Step 1: Install Kafka

```bash
# Docker Compose for Kafka + ZooKeeper
# Create: kafka/docker-compose.yml

version: '3'
services:
  zookeeper:
    image: confluentinc/cp-zookeeper:7.5.0
    environment:
      ZOOKEEPER_CLIENT_PORT: 2181

  kafka:
    image: confluentinc/cp-kafka:7.5.0
    depends_on:
      - zookeeper
    ports:
      - "9092:9092"
    environment:
      KAFKA_BROKER_ID: 1
      KAFKA_ZOOKEEPER_CONNECT: zookeeper:2181
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1

# Start:
docker-compose -f kafka/docker-compose.yml up -d
```

#### Step 2: Install Client Library

```bash
npm install --workspace app/server kafkajs
```

#### Step 3: Create Producer

Create: `app/server/src/kafka/producer.js`

```javascript
import { Kafka } from "kafkajs";

const kafka = new Kafka({
  clientId: "noveltracker",
  brokers: [process.env.KAFKA_BROKERS || "localhost:9092"],
});

const producer = kafka.producer();

await producer.connect();

export async function publishEvent(topic, event) {
  await producer.send({
    topic,
    messages: [
      {
        key: event.id,
        value: JSON.stringify(event),
        timestamp: Date.now().toString(),
      },
    ],
  });

  console.log(`[Kafka] Published to ${topic}:`, event.type);
}

// Graceful shutdown
process.on("SIGINT", async () => {
  await producer.disconnect();
});
```

#### Step 4: Create Consumers

**Consumer 1: Analytics**

Create: `app/server/src/kafka/analytics-consumer.js`

```javascript
import { Kafka } from "kafkajs";

const kafka = new Kafka({
  clientId: "noveltracker-analytics",
  brokers: ["localhost:9092"],
});

const consumer = kafka.consumer({ groupId: "analytics-group" });

await consumer.connect();
await consumer.subscribe({ topic: "novel-events", fromBeginning: true });

console.log("[Analytics] Listening for novel events...");

await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    const event = JSON.parse(message.value.toString());

    if (event.type === "novel.created") {
      console.log(`[Analytics] Track: Novel created by ${event.data.author}`);
      // Send to analytics service (Google Analytics, Mixpanel, etc.)
    }
  },
});
```

**Consumer 2: Notifications**

Create: `app/server/src/kafka/notification-consumer.js`

```javascript
import { Kafka } from "kafkajs";

const kafka = new Kafka({
  clientId: "noveltracker-notifications",
  brokers: ["localhost:9092"],
});

const consumer = kafka.consumer({ groupId: "notifications-group" });

await consumer.connect();
await consumer.subscribe({ topic: "novel-events", fromBeginning: true });

console.log("[Notifications] Listening for novel events...");

await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    const event = JSON.parse(message.value.toString());

    if (event.type === "novel.created") {
      console.log(`[Notifications] Send email: New novel "${event.data.polishTitle}"`);
      // Send notification...
    }
  },
});
```

#### Step 5: Publish Events from API

Modify: `app/server/src/routes/novels.js`

```javascript
import { publishEvent } from "../kafka/producer.js";

router.post("/novels", async (req, res) => {
  // ... create novel ...

  // Publish event (non-blocking!)
  await publishEvent("novel-events", {
    type: "novel.created",
    id: novel.id,
    data: {
      id: novel.id,
      author: novel.author,
      polishTitle: novel.polish_title,
      yearPublished: novel.year_published,
      genres: genres,
    },
    timestamp: new Date().toISOString(),
  });

  res.status(201).json(novel);
});
```

#### Step 6: Test

```bash
# Terminal 1: Analytics consumer
node app/server/src/kafka/analytics-consumer.js

# Terminal 2: Notifications consumer
node app/server/src/kafka/notification-consumer.js

# Terminal 3: Start server
npm run dev:server

# Terminal 4: Create novel
curl -X POST http://localhost:3000/api/novels \
  -H "Content-Type: application/json" \
  -d '{"author":"Kafka Test","polishTitle":"Test","originalTitle":"Test","yearPublished":2000,"genres":["Fiction"]}'

# Watch Terminals 1 & 2: both consumers receive the same event!
```

### Hands-On Task 3: AWS S3 — Upload Novel Covers

**Scenario:** Let users upload book cover images to S3 instead of storing them on the server.

#### Step 1: Create S3 Bucket

```bash
# AWS CLI (install: brew install awscli)
aws configure
# Enter: Access Key, Secret Key, Region (e.g., us-east-1)

# Create bucket (name must be globally unique)
aws s3 mb s3://noveltracker-covers-YOUR-NAME

# Enable public read (optional, for cover images)
aws s3api put-bucket-policy --bucket noveltracker-covers-YOUR-NAME --policy '{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "PublicRead",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::noveltracker-covers-YOUR-NAME/*"
  }]
}'
```

#### Step 2: Install AWS SDK

```bash
npm install --workspace app/server @aws-sdk/client-s3 @aws-sdk/s3-request-presigner multer
```

#### Step 3: Create S3 Upload Service

Create: `app/server/src/services/s3.js`

```javascript
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const BUCKET_NAME = process.env.S3_BUCKET || "noveltracker-covers-YOUR-NAME";
const REGION = process.env.AWS_REGION || "us-east-1";

const s3Client = new S3Client({ region: REGION });

// Upload file to S3
export async function uploadToS3(file, key) {
  const command = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
    Body: file.buffer,
    ContentType: file.mimetype,
    // Optional: set metadata
    Metadata: {
      originalName: file.originalname,
    },
  });

  await s3Client.send(command);

  // Return public URL
  return `https://${BUCKET_NAME}.s3.${REGION}.amazonaws.com/${key}`;
}

// Delete file from S3
export async function deleteFromS3(key) {
  const command = new DeleteObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
  });

  await s3Client.send(command);
}

// Generate presigned URL for temporary access
export async function getPresignedDownloadUrl(key, expiresIn = 3600) {
  const command = new GetObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
  });

  return await getSignedUrl(s3Client, command, { expiresIn });
}
```

#### Step 4: Add Upload Endpoint

Create: `app/server/src/routes/upload.js`

```javascript
import express from "express";
import multer from "multer";
import { uploadToS3, deleteFromS3 } from "../services/s3.js";

const router = express.Router();

// Use memory storage (don't save to disk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    // Only images
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only images allowed"), false);
    }
  },
});

// POST /api/upload — Upload a novel cover
router.post("/upload", upload.single("cover"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    // Generate unique key
    const fileExt = req.file.originalname.split(".").pop();
    const key = `covers/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;

    // Upload to S3
    const url = await uploadToS3(req.file, key);

    res.json({ url, key });
  } catch (err) {
    console.error("Upload error:", err);
    res.status(500).json({ error: "Upload failed" });
  }
});

// DELETE /api/upload/:key — Delete a cover
router.delete("/upload/:key(*)", async (req, res) => {
  try {
    await deleteFromS3(req.params.key);
    res.json({ message: "Deleted" });
  } catch (err) {
    console.error("Delete error:", err);
    res.status(500).json({ error: "Delete failed" });
  }
});

export default router;
```

#### Step 5: Wire Up Routes

Modify: `app/server/src/index.js`

```javascript
import uploadRouter from "./routes/upload.js";

app.use("/api", uploadRouter);
```

#### Step 6: Update Frontend

Modify: `app/client/src/components/NovelForm.jsx`

```jsx
// Add to state
const [coverUrl, setCoverUrl] = useState("");
const [uploading, setUploading] = useState(false);

// Add file input handler
const handleFileUpload = async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  setUploading(true);

  try {
    const formData = new FormData();
    formData.append("cover", file);

    const response = await fetch("http://localhost:3000/api/upload", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) throw new Error("Upload failed");

    const { url } = await response.json();
    setCoverUrl(url);
    setFormData((prev) => ({ ...prev, pictureUrl: url }));
  } catch (err) {
    console.error(err);
    alert("Upload failed");
  } finally {
    setUploading(false);
  }
};

// Add to form JSX
<div className="form-group">
  <label htmlFor="cover">Cover Image (optional)</label>
  <input type="file" id="cover" accept="image/*" onChange={handleFileUpload} disabled={uploading} />
  {uploading && <p>Uploading...</p>}
  {coverUrl && <img src={coverUrl} alt="Preview" style={{ maxWidth: "200px", marginTop: "10px" }} />}
</div>;
```

#### Step 7: Test

```bash
# Start server
npm run dev:server

# Start frontend
npm run dev:client

# Open http://localhost:5173
# Upload a cover image
# Check S3 bucket: aws s3 ls s3://noveltracker-covers-YOUR-NAME/covers/
```

### What to Observe

**RabbitMQ:**

- Producer sends task → returns immediately (non-blocking)
- Consumer processes tasks → acknowledges completion
- If consumer crashes, RabbitMQ redelivers unacked messages
- Multiple workers share the queue load

**Kafka:**

- One event → multiple consumers receive it
- Consumers in different groups each get a copy
- Messages persist (check retention with `kafka-topics.sh --describe`)
- Replay events by resetting consumer offset

**S3:**

- Files stored with unique keys
- Public URLs work in browser
- Low latency (CDN-backed)
- Check storage usage: `aws s3 ls s3://bucket-name --recursive --summarize`

### Self-Check Questions

1. **What is the difference between Kafka and RabbitMQ?**
   - Answer: Kafka is for event streaming (replay, multiple consumers); RabbitMQ is for task queues (one-time consumption)

2. **When would you use a message broker instead of direct HTTP calls?**
   - Answer: Async processing, decoupling services, handling traffic spikes, ensuring reliability

3. **What is a Kafka partition?**
   - Answer: A subdivision of a topic for parallelism; each partition is ordered

4. **What is a consumer group in Kafka?**
   - Answer: Multiple consumers working together; each partition is assigned to one consumer in the group

5. **Why use S3 instead of storing files on the server?**
   - Answer: Scalability (unlimited storage), durability (replicated), cost (cheaper than EC2 disk), CDN integration

6. **What is a presigned URL in S3?**
   - Answer: A temporary URL that grants time-limited access to a private object

7. **What happens if a RabbitMQ consumer crashes before acknowledging a message?**
   - Answer: The message is redelivered to another consumer

8. **What is the benefit of Kafka's log retention?**
   - Answer: Replay old events, audit trail, reprocess data with new logic

---

## Phase 16C: NoSQL Databases — When and Why

---

> **⚠️ NOTE FOR NOVELTRACKER:** PostgreSQL (what you're using) is perfect for NovelTracker. This phase is **educational** — learn when NoSQL is better than SQL, so you can choose the right database for future projects.

### What is NoSQL?

**NoSQL** = "Not Only SQL" — databases that don't use traditional table/row/column structure.

**SQL (Relational) databases:**

```
novels table:
| id  | author         | title   | year |
|-----|----------------|---------|------|
| 1   | Stanisław Lem  | Solaris | 1961 |
| 2   | Olga Tokarczuk | Prowadź | 2009 |

Fixed schema: every row has the same columns
```

**NoSQL databases:**

```
Document 1: { "author": "Stanisław Lem", "title": "Solaris", "year": 1961, "genres": ["SciFi"] }
Document 2: { "author": "Olga Tokarczuk", "title": "Prowadź", "awards": ["Nobel"], "translator": "..." }

Flexible schema: documents can have different fields
```

### Four Types of NoSQL Databases

| Type              | Example            | Best For                          | Data Model                    |
| ----------------- | ------------------ | --------------------------------- | ----------------------------- |
| **Document**      | MongoDB, Couchbase | Flexible objects, JSON-like data  | `{name: "John", age: 30}`     |
| **Key-Value**     | Redis, DynamoDB    | Caching, sessions, simple lookups | `user:123 → {data}`           |
| **Column-Family** | Cassandra, HBase   | Time-series, analytics, big data  | Wide tables, billions of rows |
| **Graph**         | Neo4j, ArangoDB    | Social networks, recommendations  | Nodes + relationships         |

### SQL vs NoSQL: When to Use Each

| Criteria           | **SQL (PostgreSQL)**                      | **NoSQL (MongoDB)**                    |
| ------------------ | ----------------------------------------- | -------------------------------------- |
| **Data structure** | Structured, fixed schema                  | Unstructured, flexible schema          |
| **Relationships**  | Complex joins (users ↔ orders ↔ products) | Simple or no joins                     |
| **Transactions**   | ACID (strong consistency)                 | BASE (eventual consistency)            |
| **Scaling**        | Vertical (bigger server)                  | Horizontal (more servers)              |
| **Query language** | SQL (standardized)                        | Custom APIs (each DB differs)          |
| **Use case**       | Banking, e-commerce, admin panels         | Social media, IoT, real-time analytics |

**ACID vs BASE:**

**ACID** (SQL):

- **A**tomic: all-or-nothing
- **C**onsistent: rules always enforced
- **I**solated: transactions don't interfere
- **D**urable: committed data never lost

**BASE** (NoSQL):

- **B**asically **A**vailable: system always responds
- **S**oft state: may be inconsistent temporarily
- **E**ventual consistency: becomes consistent eventually

### MongoDB — Document Database

**MongoDB** stores JSON-like documents (BSON = Binary JSON).

**When to use MongoDB:**

- ✅ Schema changes frequently (prototyping, evolving requirements)
- ✅ Nested/hierarchical data (comments with replies with replies...)
- ✅ Each document is self-contained (blog posts, user profiles)
- ✅ You need horizontal scaling (millions of documents)

**When NOT to use MongoDB:**

- ❌ Complex joins across tables (SQL is better)
- ❌ Financial transactions (ACID guarantees needed)
- ❌ Fixed schema that rarely changes

**Example: Blog post in MongoDB**

```javascript
{
  _id: ObjectId("507f1f77bcf86cd799439011"),
  title: "Learning NoSQL",
  author: {
    name: "John Doe",
    email: "john@example.com"
  },
  tags: ["database", "nosql", "mongodb"],
  comments: [
    {
      user: "Alice",
      text: "Great post!",
      date: ISODate("2026-11-25")
    },
    {
      user: "Bob",
      text: "Thanks for sharing",
      date: ISODate("2026-11-26")
    }
  ],
  views: 1234,
  published: true
}
```

**Same structure in PostgreSQL would need 3 tables:**

```sql
-- posts table
CREATE TABLE posts (id, title, author_id, views, published);

-- authors table
CREATE TABLE authors (id, name, email);

-- comments table
CREATE TABLE comments (id, post_id, user, text, date);
```

**MongoDB operations:**

```javascript
// Insert
db.posts.insertOne({
  title: "My Post",
  author: { name: "John" },
  tags: ["tech"],
});

// Find
db.posts.find({ tags: "tech" });

// Update
db.posts.updateOne(
  { _id: ObjectId("...") },
  { $inc: { views: 1 } }, // Increment views
);

// Delete
db.posts.deleteOne({ _id: ObjectId("...") });
```

### Cassandra — Column-Family Database

**Cassandra** handles massive datasets across many servers (petabytes, trillions of rows).

**When to use Cassandra:**

- ✅ Time-series data (sensor readings, logs, metrics)
- ✅ Write-heavy workloads (millions of writes/second)
- ✅ No single point of failure (always available)
- ✅ Linear scalability (10 servers → 10x throughput)

**When NOT to use Cassandra:**

- ❌ Complex queries with joins
- ❌ Small datasets (< 1 TB)
- ❌ Strong consistency required

**Example: IoT sensor data**

```
Partition key: sensor_id
Clustering key: timestamp

sensor_id | timestamp           | temperature | humidity
----------|---------------------|-------------|----------
sensor001 | 2026-11-25 10:00:00 | 22.5        | 45
sensor001 | 2026-11-25 10:01:00 | 22.7        | 46
sensor001 | 2026-11-25 10:02:00 | 22.6        | 45
sensor002 | 2026-11-25 10:00:00 | 19.3        | 60
```

**Cassandra is distributed:**

```
3-node cluster, replication factor = 2:
Node 1: sensors 001-333 (+ backup of 334-666)
Node 2: sensors 334-666 (+ backup of 667-999)
Node 3: sensors 667-999 (+ backup of 001-333)

If Node 1 dies, Node 3 has the backup
```

**Cassandra queries (CQL = Cassandra Query Language):**

```sql
-- Write
INSERT INTO sensor_data (sensor_id, timestamp, temperature)
VALUES ('sensor001', '2026-11-25 10:00:00', 22.5);

-- Read (must include partition key)
SELECT * FROM sensor_data
WHERE sensor_id = 'sensor001'
AND timestamp >= '2026-11-25 00:00:00';
```

### DynamoDB — AWS Managed Key-Value/Document Database

**DynamoDB** is Amazon's fully managed NoSQL database (serverless, auto-scaling).

**When to use DynamoDB:**

- ✅ You're on AWS and want zero ops (no servers to manage)
- ✅ Unpredictable traffic (auto-scales to millions of requests)
- ✅ Simple key-value or document lookups
- ✅ You want single-digit millisecond latency

**When NOT to use DynamoDB:**

- ❌ Complex queries (no joins, limited filtering)
- ❌ Cost-sensitive (can get expensive at scale)
- ❌ You need full SQL

**Data model:**

```
Table: Users
Partition Key: user_id

user_id | name         | email              | preferences
--------|--------------|--------------------|--------------
u001    | John Doe     | john@example.com   | {theme: "dark"}
u002    | Jane Smith   | jane@example.com   | {lang: "en"}
```

**DynamoDB operations (Node.js SDK):**

```javascript
import { DynamoDBClient, PutItemCommand, GetItemCommand } from "@aws-sdk/client-dynamodb";

const client = new DynamoDBClient({ region: "us-east-1" });

// Put item
await client.send(
  new PutItemCommand({
    TableName: "Users",
    Item: {
      user_id: { S: "u001" },
      name: { S: "John Doe" },
      email: { S: "john@example.com" },
    },
  }),
);

// Get item
const result = await client.send(
  new GetItemCommand({
    TableName: "Users",
    Key: { user_id: { S: "u001" } },
  }),
);
```

**DynamoDB pricing:**

- **On-Demand:** pay per request (~$1.25 per million reads)
- **Provisioned:** reserve capacity (cheaper if predictable traffic)

### SQL vs NoSQL for NovelTracker

**NovelTracker's current data:**

```
novels:
- id (UUID)
- author
- polish_title
- original_title
- year_published
- description
- is_favourite

novel_genres:
- novel_id (foreign key)
- genre

Relationships: One novel → many genres
```

**Could you use MongoDB instead?**

Yes, like this:

```javascript
{
  _id: ObjectId("..."),
  author: "Stanisław Lem",
  polishTitle: "Solaris",
  originalTitle: "Solaris",
  yearPublished: 1961,
  description: "...",
  isFavourite: true,
  genres: ["Science Fiction", "Philosophy"]  // Embedded array
}
```

**Why PostgreSQL is BETTER for NovelTracker:**

| Requirement             | PostgreSQL           | MongoDB                 |
| ----------------------- | -------------------- | ----------------------- |
| **Fixed schema**        | ✅ Enforces rules    | ⚠️ No enforcement       |
| **Genres relationship** | ✅ Foreign keys      | ⚠️ Duplicated data      |
| **Search by author**    | ✅ Fast index        | ✅ Index (same)         |
| **Data integrity**      | ✅ ACID transactions | ⚠️ Eventual consistency |
| **Query complexity**    | ✅ SQL is powerful   | ⚠️ Limited queries      |

**When you WOULD use NoSQL for a novel app:**

| Feature                  | Why NoSQL                                                                |
| ------------------------ | ------------------------------------------------------------------------ |
| **User reading history** | Cassandra: millions of "user X read page Y at time Z" events per day     |
| **Social features**      | Neo4j: "users who liked Solaris also liked Dune" (graph recommendations) |
| **User sessions**        | Redis: fast session storage with TTL (expires after 30 min)              |
| **Full-text search**     | Elasticsearch: "find novels mentioning 'space exploration'"              |

### Hands-On Task: MongoDB Basics (Optional)

**Goal:** See how MongoDB works (educational; don't replace PostgreSQL in NovelTracker).

**Step 1: Install MongoDB**

```bash
# macOS
brew tap mongodb/brew
brew install mongodb-community

# Start
brew services start mongodb-community

# Or Docker
docker run -d --name mongodb -p 27017:27017 mongo:7
```

**Step 2: Connect with `mongosh`**

```bash
mongosh

# You're now in the MongoDB shell
```

**Step 3: Create a Database and Collection**

```javascript
// Switch to database (creates if not exists)
use noveltracker_nosql

// Insert a novel
db.novels.insertOne({
  author: "Stanisław Lem",
  polishTitle: "Solaris",
  originalTitle: "Solaris",
  yearPublished: 1961,
  genres: ["Science Fiction", "Philosophy"],
  isFavourite: true,
  description: "A psychologist is sent to investigate..."
});

// Insert another
db.novels.insertOne({
  author: "Olga Tokarczuk",
  polishTitle: "Prowadź swój pług przez kości umarłych",
  originalTitle: "Drive Your Plow Over the Bones of the Dead",
  yearPublished: 2009,
  genres: ["Mystery", "Philosophical"],
  translator: "Antonia Lloyd-Jones",
  awards: ["Nike Award", "International Booker Prize"]
});
```

**Step 4: Query**

```javascript
// Find all novels
db.novels.find();

// Find by author
db.novels.find({ author: "Stanisław Lem" });

// Find by genre (array contains)
db.novels.find({ genres: "Science Fiction" });

// Find by year range
db.novels.find({ yearPublished: { $gte: 2000 } });

// Count
db.novels.countDocuments();
```

**Step 5: Update**

```javascript
// Add a field (flexible schema!)
db.novels.updateOne({ author: "Stanisław Lem" }, { $set: { pages: 204 } });

// Add to array
db.novels.updateOne({ author: "Stanisław Lem" }, { $push: { genres: "Psychological" } });
```

**Step 6: Delete**

```javascript
db.novels.deleteOne({ author: "Test Author" });
```

**Step 7: Compare to PostgreSQL**

```bash
# PostgreSQL (from NovelTracker):
psql noveltracker_dev

SELECT * FROM novels;
SELECT * FROM novels WHERE author = 'Stanisław Lem';

# MongoDB (what you just did):
db.novels.find({ author: "Stanisław Lem" });
```

**Notice:**

- MongoDB: flexible (each document can have different fields)
- PostgreSQL: rigid (every row must match the schema)
- MongoDB: genres are embedded `["SciFi", "Drama"]`
- PostgreSQL: genres are a separate table with foreign keys

### When to Use Each Database

| Use Case                                | Recommended Database  | Why                                            |
| --------------------------------------- | --------------------- | ---------------------------------------------- |
| **E-commerce (orders, inventory)**      | PostgreSQL            | Strong consistency, complex joins              |
| **Social media (posts, comments)**      | MongoDB               | Flexible schema, nested data                   |
| **Banking/Finance**                     | PostgreSQL            | ACID transactions, money requires consistency  |
| **IoT sensor data (millions/sec)**      | Cassandra             | Write-heavy, time-series, horizontal scaling   |
| **Real-time analytics**                 | ClickHouse, Cassandra | Optimized for aggregations on huge data        |
| **Session storage**                     | Redis                 | In-memory, TTL, extremely fast                 |
| **Content management**                  | MongoDB or PostgreSQL | Either works; choose based on schema stability |
| **Recommendation engine**               | Neo4j (graph)         | Relationships are first-class                  |
| **Full-text search**                    | Elasticsearch         | Specialized for searching text                 |
| **Simple CRUD app (like NovelTracker)** | PostgreSQL            | Proven, reliable, full SQL support             |

### Self-Check Questions

1. **What does NoSQL stand for?**
   - Answer: "Not Only SQL" — databases that don't use traditional relational tables

2. **What are the four types of NoSQL databases?**
   - Answer: Document (MongoDB), Key-Value (Redis), Column-Family (Cassandra), Graph (Neo4j)

3. **When would you choose MongoDB over PostgreSQL?**
   - Answer: Flexible schema, nested data, rapid prototyping, horizontal scaling needs

4. **When would you choose PostgreSQL over MongoDB?**
   - Answer: Fixed schema, complex joins, strong consistency, financial transactions

5. **What is the difference between ACID and BASE?**
   - Answer: ACID (SQL) guarantees consistency; BASE (NoSQL) favors availability and eventual consistency

6. **Why is Cassandra good for IoT data?**
   - Answer: Handles millions of writes/sec, time-series optimized, no single point of failure

7. **Why is PostgreSQL better than MongoDB for NovelTracker?**
   - Answer: Fixed schema, enforces data integrity, simple relationships, SQL is powerful for queries

8. **When would you use Redis?**
   - Answer: Caching, sessions, rate limiting, anything needing in-memory speed with TTL

---

## Phase 17: Security Best Practices

---

### Secrets Management — Never Commit Secrets

#### What are Secrets?

**Secrets** = sensitive data that should never be in code:

- Database passwords
- API keys
- JWT signing keys
- AWS access keys
- Encryption keys
- OAuth client secrets

**❌ NEVER do this:**

```javascript
// BAD! Secret committed to Git
const dbUrl = "postgresql://admin:password123@db:5432/noveltracker";
const jwtSecret = "super-secret-key";
```

**✅ Always do this:**

```javascript
// GOOD! Secret from environment variable
const dbUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_SECRET;
```

#### Secrets Management Tools

| Tool                    | Best For                | Features                                 |
| ----------------------- | ----------------------- | ---------------------------------------- |
| **AWS Secrets Manager** | AWS projects            | Auto-rotation, AWS integration           |
| **HashiCorp Vault**     | Multi-cloud, enterprise | Dynamic secrets, encryption as a service |
| **Kubernetes Secrets**  | Kubernetes              | Native k8s, base64 encoded               |
| **GitHub Secrets**      | GitHub Actions CI/CD    | Encrypted, per-repo or org               |
| **Doppler**             | Teams, multiple envs    | Easy UI, sync to deployments             |

#### AWS Secrets Manager

**Create secret:**

```bash
aws secretsmanager create-secret \
  --name noveltracker/prod/db-password \
  --secret-string "super-secure-password-here"
```

**Retrieve in code:**

```javascript
import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";

const client = new SecretsManagerClient({ region: "us-east-1" });

async function getSecret(secretName) {
  const command = new GetSecretValueCommand({ SecretId: secretName });
  const response = await client.send(command);
  return JSON.parse(response.SecretString);
}

// Use in app
const dbPassword = await getSecret("noveltracker/prod/db-password");
const dbUrl = `postgresql://admin:${dbPassword}@db:5432/noveltracker`;
```

**Cost:** $0.40/secret/month + $0.05 per 10,000 API calls.

#### HashiCorp Vault

**Install Vault:**

```bash
# macOS
brew install vault

# Or Docker
docker run -d --name=vault -p 8200:8200 vault:latest
```

**Start Vault (dev mode):**

```bash
vault server -dev

# Output:
# Root Token: hvs.1234567890abcdef
# Unseal Key: ...
export VAULT_ADDR='http://127.0.0.1:8200'
export VAULT_TOKEN='hvs.1234567890abcdef'
```

**Store secrets:**

```bash
# Store database password
vault kv put secret/noveltracker/db password=super-secure

# Store multiple secrets
vault kv put secret/noveltracker/api \
  jwt_secret=abc123 \
  aws_key=AKIAIOSFODNN7EXAMPLE
```

**Retrieve secrets:**

```bash
# Get secret
vault kv get secret/noveltracker/db

# Get specific field
vault kv get -field=password secret/noveltracker/db
```

**Use in Node.js:**

```javascript
import vault from "node-vault";

const client = vault({
  endpoint: "http://127.0.0.1:8200",
  token: process.env.VAULT_TOKEN,
});

async function getSecret(path) {
  const result = await client.read(path);
  return result.data.data;
}

// Use
const secrets = await getSecret("secret/noveltracker/db");
console.log(secrets.password);
```

#### Kubernetes Secrets

**Create secret:**

```bash
# From literal
kubectl create secret generic db-credentials \
  --from-literal=username=admin \
  --from-literal=password=super-secure

# From file
kubectl create secret generic api-keys \
  --from-file=jwt-secret=./jwt-secret.txt
```

**Use in Pod:**

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: noveltracker-server
spec:
  containers:
    - name: server
      image: noveltracker/server:latest
      env:
        # Inject as environment variable
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: db-credentials
              key: password

        - name: JWT_SECRET
          valueFrom:
            secretKeyRef:
              name: api-keys
              key: jwt-secret
```

**Or mount as file:**

```yaml
spec:
  containers:
    - name: server
      volumeMounts:
        - name: secrets
          mountPath: "/etc/secrets"
          readOnly: true
  volumes:
    - name: secrets
      secret:
        secretName: db-credentials

# Access in code:
# const password = fs.readFileSync('/etc/secrets/password', 'utf8');
```

#### Best Practices

**1. Never commit secrets to Git**

```bash
# .gitignore
.env
.env.local
.env.production
*.pem
*.key
secrets/
```

**2. Use different secrets per environment**

```
dev:     DATABASE_URL=postgresql://localhost:5432/dev
staging: DATABASE_URL=postgresql://staging-db:5432/staging
prod:    DATABASE_URL=postgresql://prod-db:5432/prod
```

**3. Rotate secrets regularly**

```bash
# AWS Secrets Manager can auto-rotate
aws secretsmanager rotate-secret \
  --secret-id noveltracker/prod/db-password \
  --rotation-lambda-arn arn:aws:lambda:...
```

**4. Use IAM roles instead of access keys (AWS)**

```javascript
// ❌ BAD (hardcoded keys)
AWS.config.update({
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
});

// ✅ GOOD (IAM role)
// EC2/ECS automatically uses IAM role
const s3 = new AWS.S3();
```

**5. Audit secret access**

```bash
# AWS CloudTrail logs who accessed secrets
aws cloudtrail lookup-events \
  --lookup-attributes AttributeKey=ResourceName,AttributeValue=noveltracker/prod/db-password
```

**6. Encrypt secrets at rest**

```bash
# AWS Secrets Manager encrypts by default with KMS
# Vault encrypts with master key
# Kubernetes Secrets: enable encryption at rest in etcd
```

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
