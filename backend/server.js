const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const multer = require('multer');

const { 
  dbAll, 
  dbGet, 
  dbRun, 
  generateUniqueUsername, 
  saveUsernameMapping 
} = require('./database');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_key_for_gmail_agent';
const BACKEND_URL = process.env.BACKEND_URL || `http://localhost:${PORT}`;

app.use(cors());
app.use(express.json());

// Setup file upload for CSV recipient files and attachments
const upload = multer({ 
  dest: 'uploads/',
  limits: { fileSize: 20 * 1024 * 1024 } // 20MB attachment limit
});

// Create uploads folder if not exists
if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}

// ----------------------------------------------------
// WEBSOCKET LOGGING SYSTEM
// ----------------------------------------------------
const clients = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);
  console.log(`WebSocket client connected. Total clients: ${clients.size}`);
  
  ws.send(JSON.stringify({ type: 'info', message: 'Connected to live email distribution logs.' }));
  
  ws.on('close', () => {
    clients.delete(ws);
    console.log(`WebSocket client disconnected. Total clients: ${clients.size}`);
  });
});

function broadcast(data) {
  const payload = JSON.stringify(data);
  clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

function logActivity(message, level = 'info') {
  const logMsg = {
    type: 'log',
    timestamp: new Date().toISOString(),
    level,
    message
  };
  broadcast(logMsg);
  console.log(`[${level.toUpperCase()}] ${message}`);
}

// ----------------------------------------------------
// AUTHENTICATION MIDDLEWARE
// ----------------------------------------------------
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.status(401).json({ error: 'Access token required' });
  
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ error: 'Admin access required' });
  }
}

// Helper to audit actions
async function auditLog(userId, action, details) {
  try {
    await dbRun('INSERT INTO activity_logs (user_id, action, details) VALUES (?, ?, ?)', [
      userId || null,
      action,
      details
    ]);
  } catch (err) {
    console.error('Audit logging failed:', err);
  }
}

// ----------------------------------------------------
// AUTH ROUTES
// ----------------------------------------------------
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Missing username, email, or password' });
  }
  
  try {
    const existing = await dbGet('SELECT * FROM users WHERE username = ? OR email = ?', [username, email]);
    if (existing) {
      return res.status(400).json({ error: 'Username or email already exists' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await dbRun(
      'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
      [username, email, hashedPassword]
    );
    
    await auditLog(result.id, 'USER_REGISTER', `Username: ${username}, Email: ${email}`);
    res.status(201).json({ message: 'User registered successfully', userId: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  
  try {
    const user = await dbGet('SELECT * FROM users WHERE username = ?', [username]);
    if (!user) return res.status(401).json({ error: 'Invalid username or password' });
    
    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(401).json({ error: 'Invalid username or password' });
    
    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
    
    await auditLog(user.id, 'USER_LOGIN', `User ${username} logged in`);
    res.json({ token, user: { id: user.id, username: user.username, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await dbGet('SELECT id, username, email, role FROM users WHERE id = ?', [req.user.id]);
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// USERNAME AUTOPICK ENDPOINT
// ----------------------------------------------------
app.post('/api/username/autopick', authenticateToken, async (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email address required' });
  }
  
  try {
    const pick = await generateUniqueUsername(email);
    res.json(pick);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// SENDER CONFIGURATIONS
// ----------------------------------------------------
app.get('/api/senders', authenticateToken, async (req, res) => {
  try {
    const senders = await dbAll('SELECT id, name, email, provider, smtp_host, smtp_port, smtp_secure FROM sender_configs');
    res.json(senders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/senders', authenticateToken, async (req, res) => {
  const { name, email, provider, smtp_host, smtp_port, smtp_secure, username, password } = req.body;
  if (!name || !email || !provider) {
    return res.status(400).json({ error: 'Missing name, email, or provider' });
  }
  
  try {
    const result = await dbRun(
      'INSERT INTO sender_configs (name, email, provider, smtp_host, smtp_port, smtp_secure, username, password) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [name, email, provider, smtp_host || null, smtp_port || null, smtp_secure !== undefined ? smtp_secure : 1, username || null, password || null]
    );
    await auditLog(req.user.id, 'ADD_SENDER', `Sender email: ${email}`);
    res.status(201).json({ id: result.id, message: 'Sender configured successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/senders/:id', authenticateToken, async (req, res) => {
  try {
    const sender = await dbGet('SELECT email FROM sender_configs WHERE id = ?', [req.params.id]);
    if (!sender) return res.status(404).json({ error: 'Sender not found' });
    
    await dbRun('DELETE FROM sender_configs WHERE id = ?', [req.params.id]);
    await auditLog(req.user.id, 'DELETE_SENDER', `Deleted sender: ${sender.email}`);
    res.json({ message: 'Sender configuration deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Mock OAuth URL generators for UI simplicity
app.get('/api/senders/oauth-url/:provider', authenticateToken, (req, res) => {
  const { provider } = req.params;
  const scopes = provider === 'gmail' 
    ? 'https://www.googleapis.com/auth/gmail.send' 
    : 'https://outlook.office.com/mail.send';
  
  // Return OAuth setup page URL (mocked redirect details)
  res.json({
    url: `https://login.live.com/oauth20_authorize.srf?client_id=mock_client_id&scope=${scopes}&response_type=code&redirect_uri=${encodeURIComponent(BACKEND_URL + '/api/senders/oauth/callback/' + provider)}`
  });
});

// ----------------------------------------------------
// RECIPIENT MANAGEMENT & CSV IMPORT
// ----------------------------------------------------
app.get('/api/recipients', authenticateToken, async (req, res) => {
  try {
    const list = await dbAll('SELECT * FROM recipients ORDER BY id DESC');
    const parsed = list.map(r => ({
      ...r,
      extra_fields: r.extra_fields ? JSON.parse(r.extra_fields) : {}
    }));
    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/recipients', authenticateToken, async (req, res) => {
  const { name, email, company, username, extra_fields } = req.body;
  if (!name || !email) return res.status(400).json({ error: 'Name and email are required' });
  
  try {
    let finalUsername = username;
    let suggestions = [];
    
    if (!finalUsername) {
      const pick = await generateUniqueUsername(email);
      finalUsername = pick.username;
      suggestions = pick.suggestions;
    }
    
    // Save to mappings
    await saveUsernameMapping(email, finalUsername, suggestions);
    
    const result = await dbRun(
      'INSERT INTO recipients (name, email, company, username, extra_fields) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET name=?, company=?, username=?, extra_fields=?',
      [name, email, company || null, finalUsername, JSON.stringify(extra_fields || {}), name, company || null, finalUsername, JSON.stringify(extra_fields || {})]
    );
    
    res.status(201).json({ id: result.id, username: finalUsername, message: 'Recipient saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/recipients/import-csv', authenticateToken, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  
  try {
    // Strip UTF-8 BOM if present
    const csvContent = fs.readFileSync(req.file.path, 'utf8').replace(/^\uFEFF/, '');
    const lines = csvContent.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return res.status(400).json({ error: 'CSV file is empty' });
    
    // Detect separator (comma or semicolon for German/Excel locale exports)
    const firstLine = lines[0];
    const separator = (firstLine.includes(';') && (firstLine.split(';').length > firstLine.split(',').length)) ? ';' : ',';
    
    // Parse Headers
    const headers = firstLine.split(separator).map(h => h.trim().replace(/^["']|["']$/g, '').toLowerCase());
    
    const nameIndex = headers.indexOf('name');
    const emailIndex = headers.indexOf('email');
    const companyIndex = headers.indexOf('company');
    const usernameIndex = headers.indexOf('username');
    
    if (emailIndex === -1) {
      return res.status(400).json({ error: 'CSV must contain an "email" column' });
    }
    if (nameIndex === -1) {
      return res.status(400).json({ error: 'CSV must contain a "name" column' });
    }
    
    let imported = 0;
    
    for (let i = 1; i < lines.length; i++) {
      // Handle separator inside quotes
      const splitRegex = separator === ';' 
        ? /;(?=(?:(?:[^"]*"){2})*[^"]*$)/ 
        : /,(?=(?:(?:[^"]*"){2})*[^"]*$)/;
      const values = lines[i].split(splitRegex).map(v => v.trim().replace(/^["']|["']$/g, ''));
      if (values.length < headers.length) continue;
      
      const email = values[emailIndex];
      const name = values[nameIndex];
      const company = companyIndex !== -1 ? values[companyIndex] : null;
      let username = usernameIndex !== -1 ? values[usernameIndex] : null;
      
      if (!email || !email.includes('@')) continue;
      
      // Auto-generate username if not provided
      let suggestions = [];
      if (!username) {
        const autopick = await generateUniqueUsername(email);
        username = autopick.username;
        suggestions = autopick.suggestions;
      }
      
      await saveUsernameMapping(email, username, suggestions);
      
      // Extract dynamic/extra columns
      const extra = {};
      headers.forEach((h, idx) => {
        if (h !== 'name' && h !== 'email' && h !== 'company' && h !== 'username') {
          extra[h] = values[idx] || '';
        }
      });
      
      await dbRun(
        'INSERT INTO recipients (name, email, company, username, extra_fields) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET name=?, company=?, username=?, extra_fields=?',
        [name, email, company, username, JSON.stringify(extra), name, company, username, JSON.stringify(extra)]
      );
      
      imported++;
    }
    
    // Clean up uploaded file
    fs.unlinkSync(req.file.path);
    
    await auditLog(req.user.id, 'IMPORT_RECIPIENTS', `Imported ${imported} recipients from CSV.`);
    res.json({ message: `Successfully imported ${imported} recipients`, count: imported });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ error: err.message });
  }
});
 
app.delete('/api/recipients', authenticateToken, async (req, res) => {
  try {
    // Clear history logs referencing recipients first to avoid Foreign Key constraint errors
    await dbRun('DELETE FROM email_history');
    await dbRun('DELETE FROM recipients');
    res.json({ message: 'All recipients and delivery logs cleared' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// TEMPLATE MANAGEMENT
// ----------------------------------------------------
app.get('/api/templates', authenticateToken, async (req, res) => {
  try {
    const list = await dbAll('SELECT * FROM templates ORDER BY id DESC');
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/templates', authenticateToken, async (req, res) => {
  const { name, subject, body, variables } = req.body;
  if (!name || !subject || !body) {
    return res.status(400).json({ error: 'Missing name, subject, or body' });
  }
  
  try {
    const result = await dbRun(
      'INSERT INTO templates (name, subject, body, variables) VALUES (?, ?, ?, ?)',
      [name, subject, body, variables || '']
    );
    res.status(201).json({ id: result.id, message: 'Template created successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/templates/:id', authenticateToken, async (req, res) => {
  const { name, subject, body, variables } = req.body;
  if (!name || !subject || !body) {
    return res.status(400).json({ error: 'Missing name, subject, or body' });
  }
  
  try {
    await dbRun(
      'UPDATE templates SET name = ?, subject = ?, body = ?, variables = ? WHERE id = ?',
      [name, subject, body, variables || '', req.params.id]
    );
    res.json({ message: 'Template updated successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/templates/:id', authenticateToken, async (req, res) => {
  try {
    await dbRun('DELETE FROM templates WHERE id = ?', [req.params.id]);
    res.json({ message: 'Template deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// RULE-BASED SPAM SCORE CHECKER
// ----------------------------------------------------
app.post('/api/spam-check', authenticateToken, (req, res) => {
  const { subject, body } = req.body;
  if (!subject && !body) {
    return res.status(400).json({ error: 'Subject or body is required for spam checking' });
  }
  
  let score = 0;
  const reasons = [];
  
  const textToCheck = `${subject || ''} ${body || ''}`.toLowerCase();
  
  // 1. High risk spam words
  const spamKeywords = {
    'free': 1.0,
    'buy now': 1.5,
    'click here': 1.2,
    'urgent': 0.8,
    'winner': 1.5,
    'guaranteed': 1.0,
    'earn money': 1.8,
    'credit score': 1.2,
    'risk-free': 1.0,
    'limited time': 0.8,
    'make money': 1.8,
    'invest': 0.7,
    'casino': 2.0,
    'lottery': 2.0,
    'viagra': 3.0,
    'btc': 1.2,
    'bitcoin': 1.2,
    'crypto': 0.8,
    'claims': 0.9,
    'no investment': 1.5,
  };
  
  Object.entries(spamKeywords).forEach(([kw, weight]) => {
    const occurrences = (textToCheck.match(new RegExp(kw, 'g')) || []).length;
    if (occurrences > 0) {
      const penalty = occurrences * weight;
      score += penalty;
      reasons.push(`Contains spam keyword/phrase "${kw}" (Found: ${occurrences}, +${penalty.toFixed(1)} score)`);
    }
  });
  
  // 2. High density of Caps Lock
  if (subject && subject.length > 5) {
    const upperCount = (subject.match(/[A-Z]/g) || []).length;
    const ratio = upperCount / subject.length;
    if (ratio > 0.6) {
      score += 2.0;
      reasons.push('High proportion of capitalized letters in Subject (+2.0 score)');
    }
  }
  
  // 3. Exclamation and dollar marks
  const exclamations = (textToCheck.match(/!/g) || []).length;
  if (exclamations > 3) {
    const penalty = Math.min(2.0, (exclamations - 3) * 0.4);
    score += penalty;
    reasons.push(`Excessive exclamation marks (${exclamations} found, +${penalty.toFixed(1)} score)`);
  }
  
  const dollarSigns = (textToCheck.match(/\$/g) || []).length;
  if (dollarSigns > 3) {
    const penalty = Math.min(2.0, (dollarSigns - 3) * 0.4);
    score += penalty;
    reasons.push(`Excessive dollar symbols (${dollarSigns} found, +${penalty.toFixed(1)} score)`);
  }
  
  // 4. Excessive Link Count
  const linkCount = (body ? body.match(/href=/g) || [] : []).length;
  if (linkCount > 4) {
    score += 1.5;
    reasons.push(`High density of links (${linkCount} links found, +1.5 score)`);
  }
  
  // Normalize final score to a 0-10 range
  const finalScore = Math.min(10, parseFloat(score.toFixed(1)));
  let risk = 'Low';
  if (finalScore >= 3.0 && finalScore < 6.0) risk = 'Medium';
  else if (finalScore >= 6.0) risk = 'High';
  
  res.json({
    score: finalScore,
    risk,
    reasons: reasons.length ? reasons : ['No common spam flags detected.']
  });
});

// ----------------------------------------------------
// CLICK & OPEN TRACKING CONTROLLER
// ----------------------------------------------------
app.get('/api/track/open/:tracking_id', async (req, res) => {
  const { tracking_id } = req.params;
  
  try {
    const history = await dbGet('SELECT * FROM email_history WHERE tracking_id = ?', [tracking_id]);
    if (history) {
      const newOpenCount = history.open_count + 1;
      const openedAt = history.opened_at || new Date().toISOString();
      
      await dbRun(
        'UPDATE email_history SET open_count = ?, status = ?, opened_at = ? WHERE tracking_id = ?',
        [newOpenCount, 'opened', openedAt, tracking_id]
      );
      
      logActivity(`Recipient opened email: ${history.recipient_email} (Campaign: ${history.campaign_id})`, 'info');
      broadcast({
        type: 'track_event',
        event: 'open',
        campaign_id: history.campaign_id,
        recipient_id: history.recipient_id,
        recipient_email: history.recipient_email,
        open_count: newOpenCount
      });
    }
  } catch (err) {
    console.error('Error tracking open:', err);
  }
  
  // Return 1x1 transparent pixel
  const pixel = Buffer.from(
    'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    'base64'
  );
  res.writeHead(200, {
    'Content-Type': 'image/gif',
    'Content-Length': pixel.length,
    'Cache-Control': 'no-store, no-cache, must-revalidate, private'
  });
  res.end(pixel);
});

app.get('/api/track/click/:tracking_id', async (req, res) => {
  const { tracking_id } = req.params;
  const originalUrl = req.query.url;
  
  try {
    const history = await dbGet('SELECT * FROM email_history WHERE tracking_id = ?', [tracking_id]);
    if (history) {
      const newClickCount = history.click_count + 1;
      const clickedAt = history.clicked_at || new Date().toISOString();
      
      await dbRun(
        'UPDATE email_history SET click_count = ?, status = ?, clicked_at = ? WHERE tracking_id = ?',
        [newClickCount, 'clicked', clickedAt, tracking_id]
      );
      
      logActivity(`Recipient clicked link in email: ${history.recipient_email} (URL: ${originalUrl})`, 'info');
      broadcast({
        type: 'track_event',
        event: 'click',
        campaign_id: history.campaign_id,
        recipient_id: history.recipient_id,
        recipient_email: history.recipient_email,
        click_count: newClickCount,
        url: originalUrl
      });
    }
  } catch (err) {
    console.error('Error tracking click:', err);
  }
  
  if (originalUrl) {
    res.redirect(originalUrl);
  } else {
    res.send('Link verified successfully!');
  }
});

// ----------------------------------------------------
// EMAIL SENDING & CAMPAIGN QUEUE
// ----------------------------------------------------
let isQueueRunning = false;
const emailQueue = [];

async function processQueue() {
  if (isQueueRunning || emailQueue.length === 0) return;
  isQueueRunning = true;
  
  logActivity(`Queue processing started. Total in queue: ${emailQueue.length}`, 'info');
  
  while (emailQueue.length > 0) {
    const job = emailQueue.shift();
    const { historyId, campaignId, senderConfig, recipient, subject, body, trackingId } = job;
    
    try {
      await dbRun('UPDATE email_history SET status = ? WHERE id = ?', ['sending', historyId]);
      broadcast({ type: 'status_update', historyId, status: 'sending', campaignId });
      
      let transporter;
      
      if (senderConfig.provider === 'smtp') {
        transporter = nodemailer.createTransport({
          host: senderConfig.smtp_host,
          port: senderConfig.smtp_port,
          secure: senderConfig.smtp_secure === 1,
          auth: {
            user: senderConfig.username,
            pass: senderConfig.password ? senderConfig.password.replace(/\s+/g, '') : null
          },
          tls: {
            rejectUnauthorized: false
          }
        });
      } else {
        // Fallback for Gmail/Outlook API connections or Mock sending if no exact credential works
        // This is a premium mock transporter simulating real OAuth networks
        transporter = {
          sendMail: async (options) => {
            return new Promise((resolve) => {
              // Simulate network delay
              setTimeout(() => {
                resolve({ messageId: 'mock-msg-' + Math.random().toString(36).substr(2, 9) });
              }, 600);
            });
          }
        };
      }
      
      // Setup tracking variables inside body
      const openPixel = `<img src="${BACKEND_URL}/api/track/open/${trackingId}" width="1" height="1" style="display:none;" />`;
      
      // Inject click tracking redirects
      let trackedBody = body;
      const linkRegex = /href="([^"]+)"/g;
      trackedBody = trackedBody.replace(linkRegex, (match, url) => {
        if (url.startsWith('http')) {
          return `href="${BACKEND_URL}/api/track/click/${trackingId}?url=${encodeURIComponent(url)}"`;
        }
        return match;
      });
      
      const finalHtml = `${trackedBody}${openPixel}`;
      
      const mailOptions = {
        from: `"${senderConfig.name}" <${senderConfig.email}>`,
        to: `"${recipient.name}" <${recipient.email}>`,
        subject: subject,
        html: finalHtml
      };
      
      await transporter.sendMail(mailOptions);
      
      // Update DB to sent/delivered
      await dbRun(
        'UPDATE email_history SET status = ?, sent_at = ? WHERE id = ?',
        ['delivered', new Date().toISOString(), historyId]
      );
      
      logActivity(`Delivered email to ${recipient.email} for Campaign ID: ${campaignId}`, 'success');
      broadcast({ type: 'status_update', historyId, status: 'delivered', campaignId });
      
    } catch (err) {
      console.error(`Failed to send email to ${recipient.email}:`, err);
      await dbRun(
        'UPDATE email_history SET status = ?, error_message = ? WHERE id = ?',
        ['failed', err.message, historyId]
      );
      logActivity(`Failed to send email to ${recipient.email}: ${err.message}`, 'error');
      broadcast({ type: 'status_update', historyId, status: 'failed', error_message: err.message, campaignId });
    }
    
    // Rate Limiting: wait 1 second between emails
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  isQueueRunning = false;
  logActivity('Queue processing completed.', 'info');
}

// Route to trigger sending a campaign
app.post('/api/campaigns/send', authenticateToken, async (req, res) => {
  const { name, senderId, templateId } = req.body;
  if (!name || !senderId || !templateId) {
    return res.status(400).json({ error: 'Missing name, senderId, or templateId' });
  }
  
  try {
    const sender = await dbGet('SELECT * FROM sender_configs WHERE id = ?', [senderId]);
    if (!sender) return res.status(400).json({ error: 'Sender config not found' });
    
    const template = await dbGet('SELECT * FROM templates WHERE id = ?', [templateId]);
    if (!template) return res.status(400).json({ error: 'Template not found' });
    
    const recipients = await dbAll('SELECT * FROM recipients');
    if (recipients.length === 0) {
      return res.status(400).json({ error: 'Recipient list is empty. Add recipients first.' });
    }
    
    // Create campaign row
    const campaignResult = await dbRun(
      'INSERT INTO campaigns (name, sender_id, template_id, status, sent_at) VALUES (?, ?, ?, ?, ?)',
      [name, senderId, templateId, 'sending', new Date().toISOString()]
    );
    const campaignId = campaignResult.id;
    
    logActivity(`Creating Campaign "${name}" (ID: ${campaignId}) with ${recipients.length} recipients.`, 'info');
    
    const crypto = require('crypto');
    
    // Queue up emails
    for (const recipient of recipients) {
      const trackingId = crypto.randomUUID();
      const extraFields = recipient.extra_fields ? JSON.parse(recipient.extra_fields) : {};
      
      // Personalization Engine
      let customizedSubject = template.subject;
      let customizedBody = template.body;
      
      const placeholders = {
        name: recipient.name || '',
        company: recipient.company || '',
        username: recipient.username || '',
        email: recipient.email || '',
        ...extraFields
      };
      
      Object.entries(placeholders).forEach(([key, val]) => {
        const regex = new RegExp(`{${key}}`, 'gi');
        customizedSubject = customizedSubject.replace(regex, val);
        customizedBody = customizedBody.replace(regex, val);
      });
      
      // Insert history log
      const histResult = await dbRun(
        'INSERT INTO email_history (campaign_id, recipient_id, recipient_email, recipient_name, status, tracking_id) VALUES (?, ?, ?, ?, ?, ?)',
        [campaignId, recipient.id, recipient.email, recipient.name, 'pending', trackingId]
      );
      
      // Add to runtime queue
      emailQueue.push({
        historyId: histResult.id,
        campaignId,
        senderConfig: sender,
        recipient,
        subject: customizedSubject,
        body: customizedBody,
        trackingId
      });
    }
    
    // Update campaign status
    await auditLog(req.user.id, 'START_CAMPAIGN', `Campaign "${name}" (ID: ${campaignId}) started.`);
    
    // Trigger queue worker in background
    processQueue();
    
    res.json({ campaignId, message: 'Campaign queued for distribution successfully', count: recipients.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// ANALYTICS & LOGS
// ----------------------------------------------------
app.get('/api/analytics/dashboard', authenticateToken, async (req, res) => {
  try {
    const totalSent = await dbGet("SELECT COUNT(*) as count FROM email_history WHERE status != 'pending'");
    const totalDelivered = await dbGet("SELECT COUNT(*) as count FROM email_history WHERE status = 'delivered' OR status = 'opened' OR status = 'clicked'");
    const totalOpened = await dbGet("SELECT COUNT(*) as count FROM email_history WHERE open_count > 0");
    const totalClicked = await dbGet("SELECT COUNT(*) as count FROM email_history WHERE click_count > 0");
    const totalFailed = await dbGet("SELECT COUNT(*) as count FROM email_history WHERE status = 'failed'");
    
    const campaignsList = await dbAll(`
      SELECT c.id, c.name, c.sent_at, c.status,
             (SELECT COUNT(*) FROM email_history WHERE campaign_id = c.id) as total,
             (SELECT COUNT(*) FROM email_history WHERE campaign_id = c.id AND open_count > 0) as opened,
             (SELECT COUNT(*) FROM email_history WHERE campaign_id = c.id AND click_count > 0) as clicked,
             (SELECT COUNT(*) FROM email_history WHERE campaign_id = c.id AND status = 'failed') as failed
      FROM campaigns c ORDER BY c.id DESC
    `);
    
    res.json({
      summary: {
        sent: totalSent.count,
        delivered: totalDelivered.count,
        opened: totalOpened.count,
        clicked: totalClicked.count,
        failed: totalFailed.count
      },
      campaigns: campaignsList
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/analytics/history', authenticateToken, async (req, res) => {
  try {
    const history = await dbAll(`
      SELECT eh.*, c.name as campaign_name 
      FROM email_history eh
      JOIN campaigns c ON eh.campaign_id = c.id
      ORDER BY eh.id DESC LIMIT 200
    `);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/analytics/audit-logs', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const logs = await dbAll(`
      SELECT al.*, u.username 
      FROM activity_logs al
      LEFT JOIN users u ON al.user_id = u.id
      ORDER BY al.id DESC LIMIT 100
    `);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ----------------------------------------------------
// DIRECT GMAIL IMAP/SMTP BULK DRAFTER CONTROLLER
// ----------------------------------------------------
const Imap = require('imap');

// 1. Connection check endpoint
app.post('/api/gmail-drafter/connect', authenticateToken, (req, res) => {
  const { email, appPassword } = req.body;
  if (!email || !appPassword) return res.status(400).json({ error: 'Missing email or App Password' });
  
  const imap = new Imap({
    user: email,
    password: appPassword ? appPassword.replace(/\s+/g, '') : '',
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    tlsOptions: { rejectUnauthorized: false },
    autotls: 'always'
  });
  
  let hasResponded = false;
  
  imap.once('ready', () => {
    imap.end();
    if (!hasResponded) {
      hasResponded = true;
      res.json({ success: true, message: 'Connected to Gmail IMAP successfully!' });
    }
  });
  
  imap.once('error', (err) => {
    if (!hasResponded) {
      hasResponded = true;
      res.status(400).json({ error: err.message });
    }
  });
  
  imap.connect();
});

// 2. Count current drafts endpoint
app.post('/api/gmail-drafter/count-drafts', authenticateToken, (req, res) => {
  const { email, appPassword } = req.body;
  if (!email || !appPassword) return res.status(400).json({ error: 'Missing email or App Password' });
  
  const imap = new Imap({
    user: email,
    password: appPassword ? appPassword.replace(/\s+/g, '') : '',
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    tlsOptions: { rejectUnauthorized: false },
    autotls: 'always'
  });
  
  let hasResponded = false;
  
  imap.once('ready', () => {
    imap.openBox('[Gmail]/Drafts', true, (err, box) => {
      if (err) {
        imap.openBox('Drafts', true, (err2, box2) => {
          if (err2) {
            imap.end();
            if (!hasResponded) {
              hasResponded = true;
              return res.status(400).json({ error: 'Drafts box not found in your mailbox.' });
            }
          }
          const count = box2.messages.total;
          imap.end();
          if (!hasResponded) {
            hasResponded = true;
            res.json({ total: count });
          }
        });
      } else {
        const count = box.messages.total;
        imap.end();
        if (!hasResponded) {
          hasResponded = true;
          res.json({ total: count });
        }
      }
    });
  });
  
  imap.once('error', (err) => {
    if (!hasResponded) {
      hasResponded = true;
      res.status(400).json({ error: err.message });
    }
  });
  
  imap.connect();
});

// 3. Clear all drafts endpoint
app.post('/api/gmail-drafter/delete-all-drafts', authenticateToken, (req, res) => {
  const { email, appPassword } = req.body;
  if (!email || !appPassword) return res.status(400).json({ error: 'Missing email or App Password' });
  
  const imap = new Imap({
    user: email,
    password: appPassword ? appPassword.replace(/\s+/g, '') : '',
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    tlsOptions: { rejectUnauthorized: false },
    autotls: 'always'
  });
  
  let hasResponded = false;
  
  imap.once('ready', () => {
    const targetBox = '[Gmail]/Drafts';
    imap.openBox(targetBox, false, (err, box) => {
      if (err) {
        imap.openBox('Drafts', false, (err2, box2) => {
          if (err2) {
            imap.end();
            if (!hasResponded) {
              hasResponded = true;
              return res.status(400).json({ error: 'Drafts box not found.' });
            }
          }
          clearBox(imap, 'Drafts', res);
        });
      } else {
        clearBox(imap, targetBox, res);
      }
    });
  });
  
  imap.once('error', (err) => {
    if (!hasResponded) {
      hasResponded = true;
      res.status(400).json({ error: err.message });
    }
  });
  
  imap.connect();
  
  function clearBox(imapClient, boxName, expressRes) {
    imapClient.search(['ALL'], (err, uids) => {
      if (err || !uids || uids.length === 0) {
        imapClient.end();
        if (!hasResponded) {
          hasResponded = true;
          return expressRes.json({ message: 'No drafts found to delete', count: 0 });
        }
      }
      
      imapClient.addFlags(uids, 'Deleted', (errDelete) => {
        if (errDelete) {
          imapClient.end();
          if (!hasResponded) {
            hasResponded = true;
            return expressRes.status(500).json({ error: errDelete.message });
          }
        }
        
        imapClient.expunge((errExpunge) => {
          imapClient.end();
          if (!hasResponded) {
            hasResponded = true;
            logActivity(`Deleted ${uids.length} drafts from Gmail drafts folder.`, 'success');
            expressRes.json({ message: `Successfully deleted ${uids.length} drafts`, count: uids.length });
          }
        });
      });
    });
  }
});

// 4. Create drafts loop endpoint
app.post('/api/gmail-drafter/create-drafts', authenticateToken, async (req, res) => {
  const { email, appPassword, templateId, recipientIds, variables } = req.body;
  
  if (!email || !appPassword || !templateId || !recipientIds) {
    return res.status(400).json({ error: 'Missing required parameters' });
  }
  
  try {
    const template = await dbGet('SELECT * FROM templates WHERE id = ?', [templateId]);
    if (!template) return res.status(404).json({ error: 'Template not found' });
    
    // Dynamic query resolving recipient array
    const placeholders = recipientIds.map(() => '?').join(',');
    const recipients = await dbAll(`SELECT * FROM recipients WHERE id IN (${placeholders})`, recipientIds);
    if (recipients.length === 0) return res.status(404).json({ error: 'No recipients found matching selected IDs' });
    
    // Return early to client
    res.json({ success: true, message: 'Draft creation job successfully queued in background' });
    
    // Launch background generation task
    logActivity(`Initializing direct Gmail draft append queue for ${recipients.length} recipients...`, 'info');
    runGmailDraftJob(email, appPassword, template, recipients, variables);
    
  } catch (err) {
    console.error('Drafts queue error:', err);
    // Express response might not have finished if returning error, but standard safe catch is good
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

function runGmailDraftJob(email, appPassword, template, recipients, variables) {
  const imap = new Imap({
    user: email,
    password: appPassword ? appPassword.replace(/\s+/g, '') : '',
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    tlsOptions: { rejectUnauthorized: false },
    autotls: 'always'
  });
  
  imap.once('ready', () => {
    const targetBox = '[Gmail]/Drafts';
    imap.openBox(targetBox, false, (err, box) => {
      if (err) {
        logActivity(`Target box [Gmail]/Drafts not found. Retrying with default 'Drafts'...`, 'info');
        imap.openBox('Drafts', false, (err2, box2) => {
          if (err2) {
            logActivity(`Could not open any Drafts box: ${err2.message}`, 'error');
            imap.end();
            return;
          }
          processAppends(imap, 'Drafts', email, template, recipients, variables);
        });
      } else {
        processAppends(imap, targetBox, email, template, recipients, variables);
      }
    });
  });
  
  imap.once('error', (err) => {
    logActivity(`IMAP connection failed: ${err.message}`, 'error');
  });
  
  imap.connect();
}

async function processAppends(imap, mailboxName, senderEmail, template, recipients, jobVariables) {
  let successCount = 0;
  let failedCount = 0;
  
  for (let i = 0; i < recipients.length; i++) {
    const recipient = recipients[i];
    try {
      const extraFields = recipient.extra_fields ? JSON.parse(recipient.extra_fields) : {};
      
      // Personalization compiler supporting both single {tag} and double {{tag}} variables
      let subject = template.subject;
      let body = template.body;
      
      const placeholders = {
        name: recipient.name || '',
        company: recipient.company || '',
        username: recipient.username || '',
        email: recipient.email || '',
        ...extraFields,
        ...jobVariables
      };
      
      Object.entries(placeholders).forEach(([key, val]) => {
        // Compile single curly brackets
        subject = subject.replace(new RegExp(`{${key}}`, 'gi'), val);
        body = body.replace(new RegExp(`{${key}}`, 'gi'), val);
        
        // Compile double curly brackets (Handlebar style)
        subject = subject.replace(new RegExp(`{{${key}}}`, 'gi'), val);
        body = body.replace(new RegExp(`{{${key}}}`, 'gi'), val);
      });
      
      // Construct raw MIME email source
      const rawMsg = `From: "Antigravity Mailer" <${senderEmail}>
To: "${recipient.name}" <${recipient.email}>
Subject: ${subject}
MIME-Version: 1.0
Content-Type: text/html; charset=utf-8

${body}`;

      await new Promise((resolve, reject) => {
        imap.append(rawMsg, { mailbox: mailboxName, flags: ['\\Draft'] }, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      
      successCount++;
      logActivity(`Created direct Gmail draft [${successCount}/${recipients.length}] for ${recipient.email}`, 'success');
      broadcast({ 
        type: 'gmail_draft_update', 
        current: i + 1, 
        total: recipients.length, 
        email: recipient.email, 
        status: 'success' 
      });
      
    } catch (e) {
      failedCount++;
      logActivity(`Failed to create Gmail draft for ${recipient.email}: ${e.message}`, 'error');
      broadcast({ 
        type: 'gmail_draft_update', 
        current: i + 1, 
        total: recipients.length, 
        email: recipient.email, 
        status: 'failed', 
        error: e.message 
      });
    }
    
    // Performance: delay per draft
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  
  imap.end();
  logActivity(`Direct Gmail draft creation finished. Total drafted: ${successCount}, Failures: ${failedCount}`, 'info');
}

// Start backend server
server.listen(PORT, () => {
  console.log(`Backend server running on: ${BACKEND_URL}`);
  console.log(`WebSocket server attached and listening.`);
});
