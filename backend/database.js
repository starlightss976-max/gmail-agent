const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.resolve(__dirname, 'data.db');
const dbExists = fs.existsSync(dbPath);

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
    initializeDatabase();
  }
});

// Helper function to run query returning all rows
function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

// Helper function to run query returning single row
function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

// Helper function to run insert/update/delete
function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

// Database initialization from schema.sql
function initializeDatabase() {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  
  db.exec(schema, (err) => {
    if (err) {
      console.error('Error initializing database tables:', err);
    } else {
      console.log('Database tables initialized successfully.');
      // Create seed user and templates if none exist
      createDefaultAdmin();
      createDefaultTemplates();
    }
  });
}

async function createDefaultAdmin() {
  try {
    const admin = await dbGet('SELECT * FROM users WHERE username = ?', ['admin']);
    if (!admin) {
      const bcrypt = require('bcryptjs');
      const hashedPassword = await bcrypt.hash('admin123', 10);
      await dbRun(
        'INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)',
        ['admin', 'admin@example.com', hashedPassword, 'admin']
      );
      console.log('Created default admin account (username: admin, password: admin123).');
    }
  } catch (err) {
    console.error('Failed to create default admin:', err);
  }
}

async function createDefaultTemplates() {
  try {
    const template = await dbGet('SELECT * FROM templates WHERE name = ?', ['Direct Message Notification']);
    if (!template) {
      await dbRun(
        'INSERT INTO templates (name, subject, body, variables) VALUES (?, ?, ?, ?)',
        [
          'Direct Message Notification',
          'New Message for {name} from {company}',
          `<div style="font-family: sans-serif; padding: 20px; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; rounded-2xl;">
  <h2 style="color: #4F46E5;">Hello {name},</h2>
  <p>You have received a new message regarding your username <strong>{username}</strong>:</p>
  <blockquote style="background-color: #f8fafc; border-left: 4px solid #4F46E5; padding: 15px; margin: 20px 0; color: #475569; font-style: italic;">
    {message}
  </blockquote>
  <p style="font-size: 12px; color: #94a3b8; margin-top: 30px;">
    Sent automatically by Antigravity Mail Campaign Distributor.
  </p>
</div>`,
          'name,company,username,message'
        ]
      );
      console.log('Created default message template (Direct Message Notification).');
    }
  } catch (err) {
    console.error('Failed to seed default templates:', err);
  }
}

/**
 * Username Autopick System
 * Auto-generates usernames based on email patterns, checks for duplicates, and lists suggestions.
 */
function generateUsernameBase(email) {
  const parts = email.split('@');
  if (parts.length < 2) return 'user';
  
  const localPart = parts[0].toLowerCase();
  
  // Clean special characters but keep letters, numbers, dots, and underscores
  const cleanBase = localPart.replace(/[^a-z0-9._]/g, '');
  return cleanBase || 'user';
}

async function generateUniqueUsername(email) {
  const base = generateUsernameBase(email);
  
  // Try direct variations first
  const variations = [
    base,
    base.replace(/[._]/g, ''), // e.g., john.doe -> johndoe
    base.replace(/[._]/g, '_'), // e.g., john.doe -> john_doe
  ];
  
  // Clean variations from duplicates in our list
  const uniqueVariations = [...new Set(variations)];
  
  // Check variations against the database
  for (const variant of uniqueVariations) {
    const existing = await dbGet(
      'SELECT id FROM username_mappings WHERE username = ? UNION SELECT id FROM users WHERE username = ?', 
      [variant, variant]
    );
    if (!existing) {
      return { username: variant, suggestions: [] };
    }
  }
  
  // If all basic variations are taken, suggest with numeric suffixes
  let count = 1;
  let finalUsername = '';
  const suggestions = [];
  
  while (suggestions.length < 3) {
    const candidate = `${base}${count}`;
    const existing = await dbGet(
      'SELECT id FROM username_mappings WHERE username = ? UNION SELECT id FROM users WHERE username = ?', 
      [candidate, candidate]
    );
    if (!existing) {
      if (!finalUsername) {
        finalUsername = candidate;
      } else {
        suggestions.push(candidate);
      }
    }
    count++;
  }
  
  return { username: finalUsername, suggestions };
}

async function saveUsernameMapping(email, username, suggestions = []) {
  try {
    await dbRun(
      'INSERT INTO username_mappings (email, username, variations) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET username = ?, variations = ?',
      [email, username, JSON.stringify(suggestions), username, JSON.stringify(suggestions)]
    );
  } catch (err) {
    console.error('Error saving username mapping:', err);
  }
}

module.exports = {
  db,
  dbAll,
  dbGet,
  dbRun,
  generateUniqueUsername,
  saveUsernameMapping
};
