import React, { useState, useEffect, useRef } from 'react';
import { 
  Mail, Users, Layout, Play, History, ShieldAlert, 
  Settings, LogOut, CheckCircle, AlertTriangle, XCircle, 
  Send, Sparkles, Sun, Moon, Database, Upload, Download,
  Plus, Trash2, Eye, RefreshCw, BarChart2, Check, ExternalLink,
  ChevronRight, Activity
} from 'lucide-react';

// Setup default backend url
const API_URL = ''; // Empty string since we've proxied /api inside Vite

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(null);
  const [view, setView] = useState('overview'); // overview, senders, recipients, templates, campaigns, history, audit
  const [darkMode, setDarkMode] = useState(true);
  
  // App state
  const [senders, setSenders] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [analytics, setAnalytics] = useState({ summary: { sent: 0, delivered: 0, opened: 0, clicked: 0, failed: 0 }, campaigns: [] });
  const [emailHistory, setEmailHistory] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [liveLogs, setLiveLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // WebSocket reference
  const ws = useRef(null);

  // Authentication State
  const [authMode, setAuthMode] = useState('login'); // login, register
  const [usernameInput, setUsernameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  // Senders state
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [senderProvider, setSenderProvider] = useState('smtp'); // smtp, gmail, outlook
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');

  // Recipient input state
  const [recipName, setRecipName] = useState('');
  const [recipEmail, setRecipEmail] = useState('');
  const [recipCompany, setRecipCompany] = useState('');
  const [recipUsername, setRecipUsername] = useState('');
  const [recipExtra, setRecipExtra] = useState('');
  const [recipMessage, setRecipMessage] = useState('');
  const [recipientTab, setRecipientTab] = useState('manual'); // manual, csv
  const [csvFile, setCsvFile] = useState(null);

  // Template editor state
  const [tempId, setTempId] = useState(null);
  const [tempName, setTempName] = useState('');
  const [tempSubject, setTempSubject] = useState('');
  const [tempBody, setTempBody] = useState('<div style="font-family: sans-serif; padding: 20px; color: #333;">\n  <h2>Hello {name},</h2>\n  <p>Thank you for connecting with us.</p>\n  <p>Your unique username is <strong>{username}</strong>.</p>\n  <p>Check out our website: <a href="https://google.com" style="color: #4F46E5; text-decoration: underline;">Click Here</a></p>\n</div>');
  const [tempVariables, setTempVariables] = useState('name,company,username');
  const [previewRecipient, setPreviewRecipient] = useState(null);

  // Campaign creation state
  const [campName, setCampName] = useState('');
  const [campSenderId, setCampSenderId] = useState('');
  const [campTemplateId, setCampTemplateId] = useState('');
  const [spamCheckResult, setSpamCheckResult] = useState(null);
  const [spamChecking, setSpamChecking] = useState(false);

  // Gmail direct bulk drafter states
  const [gmailDrafterEmail, setGmailDrafterEmail] = useState('');
  const [gmailDrafterAppPassword, setGmailDrafterAppPassword] = useState('');
  const [gmailDrafterTemplateId, setGmailDrafterTemplateId] = useState('');
  const [gmailDrafterSelectedRecipients, setGmailDrafterSelectedRecipients] = useState([]);
  const [gmailDrafterSenderName, setGmailDrafterSenderName] = useState('Admin Team');
  const [gmailDrafterCustomMessage, setGmailDrafterCustomMessage] = useState('Your account is ready. Get started today!');
  const [gmailDrafterConnectionStatus, setGmailDrafterConnectionStatus] = useState('idle'); // idle, connecting, success, failed
  const [gmailDrafterIsDrafting, setGmailDrafterIsDrafting] = useState(false);
  const [gmailDrafterProgress, setGmailDrafterProgress] = useState({ current: 0, total: 0, email: '', status: '' });
  const [gmailDrafterCount, setGmailDrafterCount] = useState(null);
  const [gmailDrafterLogs, setGmailDrafterLogs] = useState([]);
  const [gmailDrafterMethod, setGmailDrafterMethod] = useState('browser_link'); // defaults to zero-config compose
  const [gmailDrafterGeneratedLinks, setGmailDrafterGeneratedLinks] = useState([]);

  // Fetch functions with headers
  const getHeaders = () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  });

  // Verify JWT / Fetch User Details
  useEffect(() => {
    if (token) {
      localStorage.setItem('token', token);
      fetch('/api/auth/me', { headers: getHeaders() })
        .then(res => {
          if (!res.ok) throw new Error('Session expired');
          return res.json();
        })
        .then(data => {
          setUser(data);
          logSystemEvent(`Welcome back, ${data.username}! Connecting to socket logs...`, 'success');
          connectWebSocket();
          refreshData();
        })
        .catch(err => {
          console.error(err);
          handleLogout();
        });
    } else {
      localStorage.removeItem('token');
      setUser(null);
    }
  }, [token]);

  // Clean WebSocket on unmount
  useEffect(() => {
    return () => {
      if (ws.current) ws.current.close();
    };
  }, []);

  // Sync dashboard refresh
  const refreshData = () => {
    if (!token) return;
    fetchSenders();
    fetchRecipients();
    fetchTemplates();
    fetchAnalytics();
    fetchHistory();
    if (user && user.role === 'admin') {
      fetchAuditLogs();
    }
  };

  const connectWebSocket = () => {
    // Determine websocket URL (port 5000 or same port)
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    // When proxied, backend is on port 5000. For direct connections, default to 5000
    const wsUrl = `${protocol}//localhost:5000`;
    
    ws.current = new WebSocket(wsUrl);
    
    ws.current.onopen = () => {
      console.log('WebSocket Connection Opened.');
    };
    
    ws.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'log') {
          setLiveLogs(prev => [data, ...prev].slice(0, 150));
        } else if (data.type === 'status_update') {
          // Refresh analytics and history when sending status changes
          fetchAnalytics();
          fetchHistory();
        } else if (data.type === 'track_event') {
          // Open or click occurred! Refresh history & display toast
          fetchAnalytics();
          fetchHistory();
          logSystemEvent(`Live track: ${data.event.toUpperCase()} from ${data.recipient_email}`, 'info');
        } else if (data.type === 'gmail_draft_update') {
          setGmailDrafterProgress({
            current: data.current,
            total: data.total,
            email: data.email,
            status: data.status,
            error: data.error
          });
          const logMsg = `[Gmail Draft] ${data.current}/${data.total} - ${data.email} - Status: ${data.status.toUpperCase()}${data.error ? ' (' + data.error + ')' : ''}`;
          setGmailDrafterLogs(prev => [logMsg, ...prev]);
          if (data.current === data.total) {
            setGmailDrafterIsDrafting(false);
          }
        }
      } catch (err) {
        console.error('Error parsing WS message:', err);
      }
    };
    
    ws.current.onclose = () => {
      console.log('WebSocket Connection Closed. Reconnecting in 5s...');
      setTimeout(connectWebSocket, 5000);
    };
  };

  const logSystemEvent = (message, level = 'info') => {
    const newLog = {
      type: 'log',
      timestamp: new Date().toISOString(),
      level,
      message
    };
    setLiveLogs(prev => [newLog, ...prev].slice(0, 150));
  };

  // API Fetches
  const fetchSenders = async () => {
    try {
      const res = await fetch('/api/senders', { headers: getHeaders() });
      const data = await res.json();
      setSenders(data);
      if (data.length > 0 && !campSenderId) setCampSenderId(data[0].id);
    } catch (e) { console.error('Fetch senders error', e); }
  };

  const fetchRecipients = async () => {
    try {
      const res = await fetch('/api/recipients', { headers: getHeaders() });
      const data = await res.json();
      setRecipients(data);
      if (data.length > 0) setPreviewRecipient(data[0]);
    } catch (e) { console.error('Fetch recipients error', e); }
  };

  const fetchTemplates = async () => {
    try {
      const res = await fetch('/api/templates', { headers: getHeaders() });
      const data = await res.json();
      setTemplates(data);
      if (data.length > 0 && !campTemplateId) setCampTemplateId(data[0].id);
    } catch (e) { console.error('Fetch templates error', e); }
  };

  const fetchAnalytics = async () => {
    try {
      const res = await fetch('/api/analytics/dashboard', { headers: getHeaders() });
      const data = await res.json();
      setAnalytics(data);
    } catch (e) { console.error('Fetch analytics error', e); }
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch('/api/analytics/history', { headers: getHeaders() });
      const data = await res.json();
      setEmailHistory(data);
    } catch (e) { console.error('Fetch history error', e); }
  };

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch('/api/analytics/audit-logs', { headers: getHeaders() });
      const data = await res.json();
      setAuditLogs(data);
    } catch (e) { console.error('Fetch audit error', e); }
  };

  // Auth Operations
  const handleAuth = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const payload = authMode === 'login' 
      ? { username: usernameInput, password: passwordInput }
      : { username: usernameInput, email: emailInput, password: passwordInput };
    
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      
      if (authMode === 'login') {
        setToken(data.token);
        setSuccessMsg('Logged in successfully!');
      } else {
        setAuthMode('login');
        setSuccessMsg('Registration successful! Please log in.');
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleLogout = () => {
    setToken('');
    setUser(null);
    localStorage.removeItem('token');
  };

  // Sender operations
  const handleAddSender = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/senders', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: senderName,
          email: senderEmail,
          provider: senderProvider,
          smtp_host: smtpHost,
          smtp_port: parseInt(smtpPort),
          smtp_secure: smtpSecure ? 1 : 0,
          username: smtpUser,
          password: smtpPassword
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg('Sender added successfully!');
      fetchSenders();
      // Clear forms
      setSenderName('');
      setSenderEmail('');
      setSmtpHost('');
      setSmtpUser('');
      setSmtpPassword('');
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteSender = async (id) => {
    if (!confirm('Are you sure you want to delete this sender configuration?')) return;
    try {
      const res = await fetch(`/api/senders/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg('Sender deleted.');
      fetchSenders();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // OAuth Setup Simulation
  const handleOAuthConnect = async (provider) => {
    try {
      const res = await fetch(`/api/senders/oauth-url/${provider}`, { headers: getHeaders() });
      const data = await res.json();
      logSystemEvent(`Requesting OAuth authorization link for ${provider}`, 'info');
      // In production, you redirect the window. We show a mock completion:
      const name = provider === 'gmail' ? 'Google Sender' : 'Microsoft Sender';
      const email = provider === 'gmail' ? 'office@gmail.com' : 'office@outlook.com';
      
      setTimeout(async () => {
        const saveRes = await fetch('/api/senders', {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({
            name,
            email,
            provider,
            oauth_refresh_token: 'mock_refresh_token_12345'
          })
        });
        if (saveRes.ok) {
          logSystemEvent(`Connected ${provider.toUpperCase()} account: ${email} via OAuth 2.0`, 'success');
          fetchSenders();
        }
      }, 1500);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // Username autopick helper
  const triggerAutopick = async (email) => {
    if (!email || !email.includes('@')) return;
    try {
      const res = await fetch('/api/username/autopick', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      setRecipUsername(data.username);
      if (data.suggestions && data.suggestions.length > 0) {
        setSuccessMsg(`Auto-picked username. Variations: ${data.suggestions.join(', ')}`);
      }
    } catch (e) { console.error(e); }
  };

  // Recipient addition
  const handleAddRecipient = async (e) => {
    e.preventDefault();
    let extra = {};
    if (recipExtra) {
      try { extra = JSON.parse(recipExtra); }
      catch (e) {
        setErrorMsg('Dynamic Fields must be a valid JSON object');
        return;
      }
    }
    
    if (recipMessage) {
      extra.message = recipMessage;
    }
    
    try {
      const res = await fetch('/api/recipients', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: recipName,
          email: recipEmail,
          company: recipCompany,
          username: recipUsername,
          extra_fields: extra
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg('Recipient added successfully!');
      fetchRecipients();
      // Reset
      setRecipName('');
      setRecipEmail('');
      setRecipCompany('');
      setRecipUsername('');
      setRecipExtra('');
      setRecipMessage('');
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleCSVUpload = async (e) => {
    e.preventDefault();
    if (!csvFile) return;
    const formData = new FormData();
    formData.append('file', csvFile);
    
    try {
      setLoading(true);
      const res = await fetch('/api/recipients/import-csv', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(`Successfully imported CSV: ${data.message}`);
      fetchRecipients();
      setCsvFile(null);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleClearRecipients = async () => {
    if (!confirm('Are you sure you want to delete all recipients?')) return;
    try {
      const res = await fetch('/api/recipients', { method: 'DELETE', headers: getHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to clear');
      setSuccessMsg('Recipient list and sending history cleared successfully.');
      fetchRecipients();
    } catch (e) {
      setErrorMsg(e.message);
      console.error(e);
    }
  };

  // Template CRUD
  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    const endpoint = tempId ? `/api/templates/${tempId}` : '/api/templates';
    const method = tempId ? 'PUT' : 'POST';
    
    try {
      const res = await fetch(endpoint, {
        method: method,
        headers: getHeaders(),
        body: JSON.stringify({
          name: tempName,
          subject: tempSubject,
          body: tempBody,
          variables: tempVariables
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(tempId ? 'Template updated successfully!' : 'Template created successfully!');
      fetchTemplates();
      setTempId(null);
      setTempName('');
      setTempSubject('');
      setTempBody('');
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleEditTemplate = (t) => {
    setTempId(t.id);
    setTempName(t.name);
    setTempSubject(t.subject);
    setTempBody(t.body);
    setTempVariables(t.variables || '');
    setView('templates');
  };

  const handleDeleteTemplate = async (id) => {
    if (!confirm('Delete template?')) return;
    try {
      const res = await fetch(`/api/templates/${id}`, { method: 'DELETE', headers: getHeaders() });
      if (res.ok) {
        setSuccessMsg('Template deleted.');
        fetchTemplates();
      }
    } catch (e) { console.error(e); }
  };

  // Spam score check
  const handleSpamCheck = async () => {
    if (!tempSubject && !tempBody) return;
    try {
      setSpamChecking(true);
      const res = await fetch('/api/spam-check', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ subject: tempSubject, body: tempBody })
      });
      const data = await res.json();
      setSpamCheckResult(data);
    } catch (e) {
      console.error(e);
    } finally {
      setSpamChecking(false);
    }
  };

  // Campaign launcher
  const handleStartCampaign = async (e) => {
    e.preventDefault();
    if (!campName || !campSenderId || !campTemplateId) {
      setErrorMsg('Please select a name, sender, and template');
      return;
    }
    
    try {
      setLoading(true);
      const res = await fetch('/api/campaigns/send', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: campName,
          senderId: parseInt(campSenderId),
          templateId: parseInt(campTemplateId)
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(`Campaign successfully launched: ${data.message}`);
      setView('overview');
      setCampName('');
      refreshData();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGmailDrafterConnect = async (e) => {
    e.preventDefault();
    if (!gmailDrafterEmail || !gmailDrafterAppPassword) return;
    try {
      setGmailDrafterConnectionStatus('connecting');
      const res = await fetch('/api/gmail-drafter/connect', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ email: gmailDrafterEmail, appPassword: gmailDrafterAppPassword })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Connection failed');
      setGmailDrafterConnectionStatus('success');
      setSuccessMsg('Successfully connected to Gmail IMAP server!');
      handleGmailDrafterCount();
    } catch (err) {
      setGmailDrafterConnectionStatus('failed');
      setErrorMsg(err.message);
    }
  };

  const handleGmailDrafterCount = async () => {
    if (!gmailDrafterEmail || !gmailDrafterAppPassword) return;
    try {
      const res = await fetch('/api/gmail-drafter/count-drafts', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ email: gmailDrafterEmail, appPassword: gmailDrafterAppPassword })
      });
      const data = await res.json();
      if (res.ok) {
        setGmailDrafterCount(data.total);
      }
    } catch (e) { console.error(e); }
  };

  const handleGmailDrafterClear = async () => {
    if (!confirm('⚠️ Are you sure you want to delete ALL drafts in your Gmail drafts folder? Type CONFIRM if you wish to proceed.')) return;
    if (!gmailDrafterEmail || !gmailDrafterAppPassword) return;
    try {
      const res = await fetch('/api/gmail-drafter/delete-all-drafts', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ email: gmailDrafterEmail, appPassword: gmailDrafterAppPassword })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(`Successfully cleared drafts: ${data.message}`);
      handleGmailDrafterCount();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleGmailDrafterDraft = async (e) => {
    e.preventDefault();
    if (!gmailDrafterEmail || !gmailDrafterAppPassword || !gmailDrafterTemplateId || gmailDrafterSelectedRecipients.length === 0) {
      setErrorMsg('Please select a template and at least one recipient.');
      return;
    }
    
    try {
      setGmailDrafterIsDrafting(true);
      setGmailDrafterLogs(['[System] Enqueueing draft generation job...']);
      setGmailDrafterProgress({ current: 0, total: gmailDrafterSelectedRecipients.length, email: '', status: '' });
      
      const res = await fetch('/api/gmail-drafter/create-drafts', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          email: gmailDrafterEmail,
          appPassword: gmailDrafterAppPassword,
          templateId: parseInt(gmailDrafterTemplateId),
          recipientIds: gmailDrafterSelectedRecipients.map(id => parseInt(id)),
          variables: {
            sender: gmailDrafterSenderName,
            message: gmailDrafterCustomMessage
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg('Draft campaign job started in background.');
    } catch (err) {
      setErrorMsg(err.message);
      setGmailDrafterIsDrafting(false);
    }
  };

  const handleGmailDrafterGenerateLinks = (e) => {
    e.preventDefault();
    if (!gmailDrafterTemplateId || gmailDrafterSelectedRecipients.length === 0) {
      setErrorMsg('Please select a template and at least one recipient.');
      return;
    }

    const template = templates.find(t => t.id === parseInt(gmailDrafterTemplateId));
    if (!template) {
      setErrorMsg('Selected template not found.');
      return;
    }

    const targetRecipients = recipients.filter(r => gmailDrafterSelectedRecipients.includes(r.id.toString()));
    const links = targetRecipients.map(r => {
      const extraFields = typeof r.extra_fields === 'string' ? JSON.parse(r.extra_fields) : (r.extra_fields || {});
      const placeholders = {
        name: r.name || '',
        company: r.company || '',
        username: r.username || '',
        email: r.email || '',
        message: gmailDrafterCustomMessage,
        sender: gmailDrafterSenderName,
        ...extraFields
      };

      let subject = template.subject;
      let body = template.body;

      Object.entries(placeholders).forEach(([key, val]) => {
        subject = subject.replace(new RegExp(`{${key}}`, 'gi'), val);
        body = body.replace(new RegExp(`{${key}}`, 'gi'), val);
        subject = subject.replace(new RegExp(`{{${key}}}`, 'gi'), val);
        body = body.replace(new RegExp(`{{${key}}}`, 'gi'), val);
      });

      // HTML-to-plain text conversion for native browser mailto redirects
      let plainBody = body
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<p>/gi, '')
        .replace(/<[^>]+>/g, '');

      const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(r.email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainBody)}`;

      return {
        recipientName: r.name,
        recipientEmail: r.email,
        url: gmailComposeUrl,
        clicked: false
      };
    });

    setGmailDrafterGeneratedLinks(links);
    setSuccessMsg(`Generated ${links.length} compose links! Click each link below to draft in Gmail instantly.`);
  };

  // Template compiler live rendering helper
  const getCompiledPreview = () => {
    if (!previewRecipient) return tempBody;
    let customSubject = tempSubject;
    let customBody = tempBody;
    
    const extra = previewRecipient.extra_fields || {};
    const placeholders = {
      name: previewRecipient.name || '',
      company: previewRecipient.company || '',
      username: previewRecipient.username || '',
      email: previewRecipient.email || '',
      ...extra
    };
    
    Object.entries(placeholders).forEach(([key, val]) => {
      const regex = new RegExp(`{${key}}`, 'gi');
      customSubject = customSubject.replace(regex, val);
      customBody = customBody.replace(regex, val);
    });
    
    return { subject: customSubject, body: customBody };
  };

  // Toast message cleanups
  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(''), 4500);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  useEffect(() => {
    if (errorMsg) {
      const t = setTimeout(() => setErrorMsg(''), 4500);
      return () => clearTimeout(t);
    }
  }, [errorMsg]);

  // Clean raw HTML compiler helpers
  const iframeRef = useRef(null);
  useEffect(() => {
    if (iframeRef.current) {
      const doc = iframeRef.current.contentDocument;
      if (doc) {
        doc.open();
        doc.write(getCompiledPreview().body || '');
        doc.close();
      }
    }
  }, [tempBody, previewRecipient]);

  // CSS variables for dark/light mode toggle
  const appClass = darkMode 
    ? 'bg-slate-950 text-slate-100 min-h-screen font-sans transition-colors duration-200' 
    : 'bg-slate-50 text-slate-800 min-h-screen font-sans transition-colors duration-200';

  if (!token) {
    return (
      <div className={darkMode ? 'bg-slate-950 text-slate-100 flex items-center justify-center min-h-screen p-4 font-sans' : 'bg-slate-50 text-slate-800 flex items-center justify-center min-h-screen p-4 font-sans'}>
        <div className="absolute top-4 right-4">
          <button 
            onClick={() => setDarkMode(!darkMode)}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all border border-slate-700"
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
        
        <div className="w-full max-w-md bg-slate-900/40 backdrop-blur-xl border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="flex flex-col items-center mb-8">
            <div className="p-4 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 text-indigo-500 mb-4 animate-pulse">
              <Mail size={40} />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">Antigravity Mail</h1>
            <p className="text-slate-400 mt-2 text-sm text-center">Sleek bulk email campaign distribution & intelligence</p>
          </div>

          {errorMsg && (
            <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex gap-3">
              <AlertTriangle className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex gap-3">
              <CheckCircle className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-6">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Username</label>
              <input 
                type="text" 
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                className="w-full bg-slate-950/50 border border-slate-800 rounded-2xl px-5 py-3.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
                placeholder="Enter username"
                required
              />
            </div>

            {authMode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Email Address</label>
                <input 
                  type="email" 
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full bg-slate-950/50 border border-slate-800 rounded-2xl px-5 py-3.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="Enter email address"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Password</label>
              <input 
                type="password" 
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full bg-slate-950/50 border border-slate-800 rounded-2xl px-5 py-3.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
                placeholder="Enter password"
                required
              />
            </div>

            <button 
              type="submit" 
              className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-2xl shadow-lg shadow-indigo-600/20 hover:shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
            >
              <span>{authMode === 'login' ? 'Sign In' : 'Create Account'}</span>
              <ChevronRight size={18} />
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-800 text-center">
            <button 
              onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
              className="text-indigo-400 hover:text-indigo-300 text-sm font-medium transition-colors"
            >
              {authMode === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={appClass}>
      {/* Toast Notification Container */}
      <div className="fixed bottom-5 right-5 z-50 max-w-sm space-y-3">
        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-500 text-white shadow-2xl flex items-center gap-3 animate-bounce">
            <CheckCircle size={20} className="shrink-0" />
            <span className="text-sm font-semibold">{successMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-500 text-white shadow-2xl flex items-center gap-3 animate-shake">
            <AlertTriangle size={20} className="shrink-0" />
            <span className="text-sm font-semibold">{errorMsg}</span>
          </div>
        )}
      </div>

      <div className="flex min-h-screen">
        {/* Navigation Sidebar */}
        <aside className="w-80 shrink-0 border-r border-slate-800 bg-slate-900/30 flex flex-col justify-between p-6">
          <div className="space-y-8">
            {/* Logo */}
            <div className="flex items-center gap-3 px-2">
              <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/30">
                <Mail size={22} />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-white">Antigravity Mail</h2>
                <span className="text-[10px] text-slate-500 uppercase tracking-widest font-extrabold">System Dashboard</span>
              </div>
            </div>

            {/* Menu Sections */}
            <nav className="space-y-1.5">
              <button 
                onClick={() => setView('overview')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'overview' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <BarChart2 size={18} />
                <span>Overview & Analytics</span>
              </button>

              <button 
                onClick={() => setView('senders')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'senders' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <Settings size={18} />
                <span>Sender Connections</span>
              </button>

              <button 
                onClick={() => setView('recipients')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'recipients' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <Users size={18} />
                <span>Recipient Directory</span>
              </button>

              <button 
                onClick={() => setView('templates')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'templates' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <Layout size={18} />
                <span>Templates Library</span>
              </button>

              <button 
                onClick={() => setView('campaigns')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'campaigns' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <Play size={18} />
                <span>Launch Campaign</span>
              </button>

              <button 
                onClick={() => setView('gmail-drafter')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'gmail-drafter' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <Mail size={18} />
                <span>Gmail Bulk Drafter</span>
              </button>

              <button 
                onClick={() => setView('history')}
                className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'history' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
              >
                <History size={18} />
                <span>Delivery Logs</span>
              </button>

              {user && user.role === 'admin' && (
                <button 
                  onClick={() => setView('audit')}
                  className={`w-full flex items-center gap-3.5 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all ${view === 'audit' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:bg-slate-900/50 hover:text-slate-200'}`}
                >
                  <ShieldAlert size={18} />
                  <span>Security Audit Logs</span>
                </button>
              )}
            </nav>
          </div>

          <div className="space-y-4">
            {/* User Profile Card */}
            <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 font-extrabold text-sm shrink-0">
                  {user?.username?.substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{user?.username}</p>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider font-extrabold truncate">{user?.role} ACCOUNT</p>
                </div>
              </div>
              <button 
                onClick={handleLogout}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-300 hover:bg-slate-800/50 transition-colors"
                title="Logout"
              >
                <LogOut size={16} />
              </button>
            </div>

            {/* Dark Mode and Refresh */}
            <div className="flex gap-2">
              <button 
                onClick={() => setDarkMode(!darkMode)}
                className="flex-1 py-3 rounded-2xl border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-900/50 text-xs font-semibold flex items-center justify-center gap-2 transition-all"
              >
                {darkMode ? <Sun size={14} /> : <Moon size={14} />}
                <span>{darkMode ? 'Light' : 'Dark'} Mode</span>
              </button>
              
              <button 
                onClick={refreshData}
                className="py-3 px-4 rounded-2xl border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-900/50 transition-all"
                title="Refresh Database"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col min-w-0 bg-slate-950">
          {/* Header Panel */}
          <header className="h-20 border-b border-slate-900 flex items-center justify-between px-8 bg-slate-950/70 backdrop-blur-xl shrink-0">
            <h1 className="text-xl font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Activity size={18} className="text-indigo-500" />
              <span>{view}</span>
            </h1>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>WebSocket Connected</span>
              </div>
            </div>
          </header>

          {/* Body Panels */}
          <div className="flex-1 overflow-y-auto p-8 space-y-8">
            
            {/* VIEW: OVERVIEW */}
            {view === 'overview' && (
              <div className="space-y-8">
                {/* Stats Grid */}
                <div className="grid grid-cols-5 gap-6">
                  {[
                    { title: 'Total Sent', value: analytics.summary.sent, icon: <Send size={20} />, color: 'from-blue-600/10 to-blue-600/5 text-blue-400 border-blue-500/20' },
                    { title: 'Delivered', value: analytics.summary.delivered, icon: <CheckCircle size={20} />, color: 'from-emerald-600/10 to-emerald-600/5 text-emerald-400 border-emerald-500/20' },
                    { title: 'Opened', value: analytics.summary.opened, icon: <Eye size={20} />, color: 'from-indigo-600/10 to-indigo-600/5 text-indigo-400 border-indigo-500/20' },
                    { title: 'Clicked', value: analytics.summary.clicked, icon: <Sparkles size={20} />, color: 'from-purple-600/10 to-purple-600/5 text-purple-400 border-purple-500/20' },
                    { title: 'Bounced/Failed', value: analytics.summary.failed, icon: <XCircle size={20} />, color: 'from-rose-600/10 to-rose-600/5 text-rose-400 border-rose-500/20' },
                  ].map((card, idx) => (
                    <div key={idx} className={`p-6 rounded-3xl bg-gradient-to-b ${card.color} border flex flex-col justify-between h-36`}>
                      <div className="flex justify-between items-center text-slate-400">
                        <span className="text-xs font-bold uppercase tracking-wider">{card.title}</span>
                        {card.icon}
                      </div>
                      <span className="text-4xl font-extrabold tracking-tight text-white">{card.value}</span>
                    </div>
                  ))}
                </div>

                {/* Analytical Charts */}
                <div className="grid grid-cols-2 gap-8">
                  {/* Campaign Performance Bar Chart */}
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-6">Recent Campaigns Distribution</h3>
                    {analytics.campaigns.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-64 text-slate-500">
                        <BarChart2 size={40} className="mb-2" />
                        <span className="text-xs">No active campaigns. Trigger one to view metrics!</span>
                      </div>
                    ) : (
                      <div className="h-64 flex items-end gap-3 px-4 pb-2">
                        {analytics.campaigns.slice(0, 7).map((c, idx) => {
                          const maxVal = Math.max(...analytics.campaigns.map(x => x.total)) || 1;
                          const heightPct = (c.total / maxVal) * 100;
                          return (
                            <div key={idx} className="flex-1 flex flex-col items-center group relative h-full justify-end">
                              {/* Hover details */}
                              <div className="absolute bottom-full mb-2 bg-slate-950 border border-slate-800 rounded-lg p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none text-[10px] w-32 space-y-1 z-10">
                                <p className="font-bold truncate text-white">{c.name}</p>
                                <p className="text-slate-400">Total: {c.total}</p>
                                <p className="text-emerald-400">Opened: {c.opened}</p>
                                <p className="text-purple-400">Clicked: {c.clicked}</p>
                              </div>
                              {/* Bars container */}
                              <div className="w-full flex items-end gap-1" style={{ height: `${heightPct}%` }}>
                                <div className="flex-1 bg-indigo-600 rounded-t" style={{ height: '100%' }}></div>
                                <div className="flex-1 bg-emerald-500 rounded-t" style={{ height: `${(c.opened / (c.total || 1)) * 100}%` }}></div>
                                <div className="flex-1 bg-purple-500 rounded-t" style={{ height: `${(c.clicked / (c.total || 1)) * 100}%` }}></div>
                              </div>
                              <span className="text-[9px] text-slate-500 mt-2 truncate w-full text-center">{c.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Delivery Funnel Ring chart / Pie mockup */}
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-6">Delivery Funnel Analytics</h3>
                    <div className="flex items-center justify-around h-64">
                      {/* SVG Ring charts */}
                      {(() => {
                        const total = analytics.summary.sent || 1;
                        const openPct = Math.round((analytics.summary.opened / total) * 100) || 0;
                        const clickPct = Math.round((analytics.summary.clicked / total) * 100) || 0;
                        
                        return (
                          <div className="flex gap-8 justify-center w-full">
                            <div className="flex flex-col items-center space-y-4">
                              <div className="relative flex items-center justify-center w-36 h-36">
                                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                                  <circle cx="50" cy="50" r="40" stroke="#1e293b" strokeWidth="8" fill="transparent" />
                                  <circle cx="50" cy="50" r="40" stroke="#4f46e5" strokeWidth="8" fill="transparent" 
                                          strokeDasharray="251.2" strokeDashoffset={251.2 - (251.2 * openPct) / 100} 
                                          strokeLinecap="round" />
                                </svg>
                                <span className="absolute text-xl font-black text-white">{openPct}%</span>
                              </div>
                              <span className="text-xs font-bold text-slate-400">Open Rate</span>
                            </div>

                            <div className="flex flex-col items-center space-y-4">
                              <div className="relative flex items-center justify-center w-36 h-36">
                                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                                  <circle cx="50" cy="50" r="40" stroke="#1e293b" strokeWidth="8" fill="transparent" />
                                  <circle cx="50" cy="50" r="40" stroke="#a855f7" strokeWidth="8" fill="transparent" 
                                          strokeDasharray="251.2" strokeDashoffset={251.2 - (251.2 * clickPct) / 100} 
                                          strokeLinecap="round" />
                                </svg>
                                <span className="absolute text-xl font-black text-white">{clickPct}%</span>
                              </div>
                              <span className="text-xs font-bold text-slate-400">Click-through Rate</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* WebSocket Real-time Logs Console */}
                <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 flex flex-col">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span>Real-time Distribution Stream</span>
                    </h3>
                    <button 
                      onClick={() => setLiveLogs([])}
                      className="text-xs text-slate-500 hover:text-slate-300 font-semibold"
                    >
                      Clear Console
                    </button>
                  </div>
                  <div className="bg-slate-950/80 border border-slate-900 rounded-2xl p-4 h-60 overflow-y-auto font-mono text-xs space-y-1.5 scrollbar-thin">
                    {liveLogs.length === 0 ? (
                      <p className="text-slate-600 italic">Listening for distribution activity...</p>
                    ) : (
                      liveLogs.map((log, idx) => {
                        let colorClass = 'text-slate-400';
                        if (log.level === 'success') colorClass = 'text-emerald-400';
                        else if (log.level === 'error') colorClass = 'text-rose-400 font-bold';
                        else if (log.level === 'info') colorClass = 'text-blue-400';
                        
                        return (
                          <div key={idx} className="flex gap-2.5 hover:bg-slate-900/20 px-1 py-0.5 rounded transition-colors">
                            <span className="text-slate-600">[{log.timestamp.split('T')[1].slice(0, 8)}]</span>
                            <span className={colorClass}>{log.message}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* VIEW: SENDERS */}
            {view === 'senders' && (
              <div className="grid grid-cols-3 gap-8">
                {/* Form to add config */}
                <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 h-fit space-y-6">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Configure Sender Account</h3>
                  
                  <form onSubmit={handleAddSender} className="space-y-4">
                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Display Name</label>
                      <input 
                        type="text" 
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                        placeholder="John Doe"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Sender Email Address</label>
                      <input 
                        type="email" 
                        value={senderEmail}
                        onChange={(e) => setSenderEmail(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                        placeholder="sender@example.com"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Provider Type</label>
                      <select 
                        value={senderProvider} 
                        onChange={(e) => setSenderProvider(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-indigo-500 text-sm"
                      >
                        <option value="smtp">SMTP Connection (Custom Domain)</option>
                        <option value="gmail">Gmail OAuth 2.0 Integration</option>
                        <option value="outlook">Outlook OAuth 2.0 Integration</option>
                      </select>
                    </div>

                    {senderProvider === 'smtp' ? (
                      <div className="space-y-4 pt-2 border-t border-slate-800/50">
                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">SMTP Host</label>
                          <input 
                            type="text" 
                            value={smtpHost}
                            onChange={(e) => setSmtpHost(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                            placeholder="smtp.example.com"
                            required
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">SMTP Port</label>
                            <input 
                              type="number" 
                              value={smtpPort}
                              onChange={(e) => setSmtpPort(e.target.value)}
                              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                              placeholder="465"
                              required
                            />
                          </div>
                          <div className="flex items-center h-full pt-6">
                            <label className="flex items-center gap-2 text-xs font-semibold text-slate-300 select-none">
                              <input 
                                type="checkbox" 
                                checked={smtpSecure}
                                onChange={(e) => setSmtpSecure(e.target.checked)}
                                className="w-4 h-4 accent-indigo-600"
                              />
                              <span>SSL/TLS Secure</span>
                            </label>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">SMTP Username</label>
                          <input 
                            type="text" 
                            value={smtpUser}
                            onChange={(e) => setSmtpUser(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                            placeholder="user@example.com"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">SMTP Password</label>
                          <input 
                            type="password" 
                            value={smtpPassword}
                            onChange={(e) => setSmtpPassword(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                            placeholder="Password"
                            required
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4 pt-4 border-t border-slate-800/50">
                        <p className="text-xs text-slate-400">Authenticate securely using API tokens and OAuth 2.0 protocol.</p>
                        <button 
                          type="button"
                          onClick={() => handleOAuthConnect(senderProvider)}
                          className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/10 transition-colors"
                        >
                          <ExternalLink size={14} />
                          <span>Connect {senderProvider === 'gmail' ? 'Gmail' : 'Outlook'} OAuth</span>
                        </button>
                      </div>
                    )}

                    {senderProvider === 'smtp' && (
                      <button 
                        type="submit" 
                        className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/10 transition-colors"
                      >
                        <Plus size={14} />
                        <span>Add Connection</span>
                      </button>
                    )}
                  </form>
                </div>

                {/* Configurations List */}
                <div className="col-span-2 bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Active Connections</h3>
                  {senders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-80 text-slate-500">
                      <Mail size={48} className="mb-2" />
                      <span className="text-xs">No sender accounts configured. Please add one.</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      {senders.map((s, idx) => (
                        <div key={idx} className="p-5 rounded-2xl bg-slate-950/40 border border-slate-800 flex flex-col justify-between gap-4">
                          <div>
                            <div className="flex justify-between items-start">
                              <span className="text-sm font-bold text-white truncate max-w-[150px]">{s.name}</span>
                              <span className="text-[10px] font-extrabold uppercase bg-indigo-500/10 text-indigo-400 px-2 py-0.5 rounded border border-indigo-500/15">
                                {s.provider}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1 truncate">{s.email}</p>
                            
                            {s.provider === 'smtp' && (
                              <p className="text-[10px] text-slate-500 font-mono mt-3 truncate">{s.smtp_host}:{s.smtp_port}</p>
                            )}
                          </div>
                          
                          <div className="flex justify-between items-center pt-2 border-t border-slate-900">
                            <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                              <span>Ready</span>
                            </span>
                            <button 
                              onClick={() => handleDeleteSender(s.id)}
                              className="text-rose-400 hover:text-rose-300 p-1.5 rounded hover:bg-rose-500/10 transition-colors"
                              title="Delete sender connection"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* VIEW: RECIPIENTS */}
            {view === 'recipients' && (
              <div className="grid grid-cols-3 gap-8">
                {/* Single Form Add / Bulk CSV Upload with Toggle Tabs */}
                <div className="space-y-8">
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6">
                    {/* Tab Navigation */}
                    <div className="flex bg-slate-950/60 p-1 rounded-2xl border border-slate-850">
                      <button 
                        type="button"
                        onClick={() => setRecipientTab('manual')}
                        className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${recipientTab === 'manual' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:text-slate-200'}`}
                      >
                        Add Manually
                      </button>
                      <button 
                        type="button"
                        onClick={() => setRecipientTab('csv')}
                        className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${recipientTab === 'csv' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' : 'text-slate-400 hover:text-slate-200'}`}
                      >
                        Upload CSV File
                      </button>
                    </div>

                    {recipientTab === 'manual' ? (
                      <form onSubmit={handleAddRecipient} className="space-y-4">
                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Full Name</label>
                          <input 
                            type="text" 
                            value={recipName}
                            onChange={(e) => setRecipName(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                            placeholder="Jane Doe"
                            required
                          />
                        </div>
                        
                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Email Address</label>
                          <input 
                            type="email" 
                            value={recipEmail}
                            onChange={(e) => {
                              setRecipEmail(e.target.value);
                              if (e.target.value.includes('@')) {
                                triggerAutopick(e.target.value);
                              }
                            }}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                            placeholder="jane@example.com"
                            required
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Company</label>
                            <input 
                              type="text" 
                              value={recipCompany}
                              onChange={(e) => setRecipCompany(e.target.value)}
                              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                              placeholder="Acme Corp"
                            />
                          </div>

                          <div>
                            <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Username</label>
                            <input 
                              type="text" 
                              value={recipUsername}
                              onChange={(e) => setRecipUsername(e.target.value)}
                              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                              placeholder="Autopick"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Message (Tag: {`{message}`})</label>
                          <textarea 
                            value={recipMessage}
                            onChange={(e) => setRecipMessage(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-xs h-24"
                            placeholder="Hello! Welcome to our platform..."
                          />
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Other variables (JSON)</label>
                          <input 
                            type="text"
                            value={recipExtra}
                            onChange={(e) => setRecipExtra(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-xs font-mono"
                            placeholder='{ "tier": "Gold" }'
                          />
                        </div>

                        <button 
                          type="submit" 
                          className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/10 transition-colors"
                        >
                          <Plus size={14} />
                          <span>Add Recipient</span>
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleCSVUpload} className="space-y-4">
                        <div className="border border-dashed border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center hover:border-indigo-500 transition-colors cursor-pointer bg-slate-950/30">
                          <Upload size={24} className="text-slate-500 mb-2" />
                          <label className="text-xs font-bold text-slate-300 text-center cursor-pointer">
                            <span>Click to upload CSV file</span>
                            <input 
                              type="file" 
                              accept=".csv"
                              onChange={(e) => setCsvFile(e.target.files[0])}
                              className="hidden"
                              required
                            />
                          </label>
                          {csvFile && (
                            <span className="text-[10px] text-indigo-400 font-mono mt-2 truncate w-full text-center">
                              {csvFile.name}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500 leading-relaxed">CSV must contain <strong>name</strong> and <strong>email</strong> columns. A <strong>message</strong> or other custom columns will automatically bind as variables.</p>
                        
                        <button 
                          type="submit"
                          disabled={loading}
                          className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/10 transition-colors"
                        >
                          {loading ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
                          <span>{loading ? 'Processing Import...' : 'Import CSV'}</span>
                        </button>
                      </form>
                    )}
                  </div>
                </div>

                {/* Recipient directory list */}
                <div className="col-span-2 bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6 flex flex-col h-[750px]">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Recipient Database ({recipients.length})</h3>
                    {recipients.length > 0 && (
                      <button 
                        onClick={handleClearRecipients}
                        className="text-xs text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1.5"
                      >
                        <Trash2 size={14} />
                        <span>Clear All</span>
                      </button>
                    )}
                  </div>
                  
                  <div className="flex-1 overflow-y-auto border border-slate-800 rounded-2xl bg-slate-950/40 divide-y divide-slate-900">
                    {recipients.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-500">
                        <Users size={48} className="mb-2" />
                        <span className="text-xs">No recipients found. Please import or add a recipient.</span>
                      </div>
                    ) : (
                      recipients.map((r, idx) => (
                        <div key={idx} className="p-4 flex justify-between items-center text-xs hover:bg-slate-900/10">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white text-sm">{r.name}</span>
                              {r.company && (
                                <span className="text-[10px] text-slate-500 font-semibold truncate max-w-[120px]">
                                  @ {r.company}
                                </span>
                              )}
                            </div>
                            <p className="text-slate-400 mt-0.5 font-mono">{r.email}</p>
                          </div>
                          
                          <div className="flex items-center gap-4 text-right">
                            <div>
                              <p className="text-slate-500 text-[10px] uppercase font-bold">Username</p>
                              <p className="font-mono text-indigo-400 font-semibold">{r.username}</p>
                            </div>
                            {Object.keys(r.extra_fields || {}).length > 0 && (
                              <div className="hidden md:block">
                                <p className="text-slate-500 text-[10px] uppercase font-bold">Custom tags</p>
                                <p className="text-slate-400 font-mono text-[10px]">{JSON.stringify(r.extra_fields)}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* VIEW: TEMPLATES */}
            {view === 'templates' && (
              <div className="grid grid-cols-2 gap-8">
                {/* Template Form / Builder */}
                <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6 h-fit">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">{tempId ? 'Edit Email Template' : 'Compose Email Template'}</h3>
                  
                  <form onSubmit={handleSaveTemplate} className="space-y-4">
                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Template Name</label>
                      <input 
                        type="text" 
                        value={tempName}
                        onChange={(e) => setTempName(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                        placeholder="Welcome Email"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Subject Line</label>
                      <input 
                        type="text" 
                        value={tempSubject}
                        onChange={(e) => setTempSubject(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                        placeholder="Hi {name}, Welcome aboard!"
                        required
                      />
                    </div>

                    <div>
                      <div className="flex justify-between items-center mb-2">
                        <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider">HTML Body Editor</label>
                        <span className="text-[10px] text-indigo-400 font-bold font-mono">Variables: {`{name}, {company}, {username}`}</span>
                      </div>
                      <textarea 
                        value={tempBody}
                        onChange={(e) => setTempBody(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-xs font-mono h-80"
                        required
                      />
                    </div>

                    <div className="flex gap-4">
                      <button 
                        type="button"
                        onClick={handleSpamCheck}
                        disabled={spamChecking}
                        className="flex-1 py-3 border border-slate-800 text-slate-300 text-xs font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-slate-900/50 transition-colors"
                      >
                        {spamChecking ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} className="text-yellow-500" />}
                        <span>Analyze Spam Score</span>
                      </button>

                      <button 
                        type="submit" 
                        className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/10 transition-colors"
                      >
                        <Plus size={14} />
                        <span>{tempId ? 'Save Changes' : 'Create Template'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Spam Check Result Popup within sidebar */}
                  {spamCheckResult && (
                    <div className={`p-5 rounded-2xl border ${spamCheckResult.risk === 'High' ? 'bg-rose-500/10 border-rose-500/20 text-rose-300' : spamCheckResult.risk === 'Medium' ? 'bg-yellow-500/10 border-yellow-500/20 text-yellow-300' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'} space-y-3`}>
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-extrabold uppercase tracking-wider">Spam Score Analysis</span>
                        <span className="text-sm font-black">{spamCheckResult.score} / 10 ({spamCheckResult.risk} Risk)</span>
                      </div>
                      <ul className="text-[10px] space-y-1 font-mono list-disc pl-4 text-slate-300">
                        {spamCheckResult.reasons.map((r, idx) => <li key={idx}>{r}</li>)}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Template live preview & list */}
                <div className="space-y-8 flex flex-col h-full">
                  {/* Live Render Frame */}
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 flex flex-col h-96">
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <Eye size={14} className="text-indigo-400" />
                        <span>Real-time Live Preview</span>
                      </h3>
                      {recipients.length > 0 && (
                        <select 
                          className="bg-slate-950 border border-slate-800 text-[10px] rounded px-2 py-1 text-slate-300"
                          onChange={(e) => setPreviewRecipient(recipients.find(r => r.id === parseInt(e.target.value)))}
                        >
                          {recipients.map(r => <option key={r.id} value={r.id}>Preview as: {r.name}</option>)}
                        </select>
                      )}
                    </div>
                    <div className="flex-1 bg-white rounded-2xl overflow-hidden border border-slate-300/10 flex flex-col">
                      <div className="bg-slate-100 border-b border-slate-200 p-3 text-slate-700 text-xs font-mono">
                        <strong>Subject:</strong> {getCompiledPreview().subject}
                      </div>
                      <iframe ref={iframeRef} className="flex-1 bg-white border-0" title="Preview Frame" />
                    </div>
                  </div>

                  {/* List of Templates */}
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6 flex-1 overflow-y-auto min-h-60">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Templates Library</h3>
                    
                    {templates.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-10 text-slate-500">
                        <Layout size={40} className="mb-2" />
                        <span className="text-xs">No templates configured yet.</span>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {templates.map((t, idx) => (
                          <div key={idx} className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800 flex justify-between items-center">
                            <div>
                              <span className="text-sm font-bold text-white block">{t.name}</span>
                              <span className="text-xs text-slate-400 font-mono line-clamp-1 mt-0.5">{t.subject}</span>
                            </div>
                            
                            <div className="flex gap-2">
                              <button 
                                onClick={() => handleEditTemplate(t)}
                                className="p-1.5 text-indigo-400 hover:text-indigo-300 rounded hover:bg-indigo-500/10 transition-colors text-xs font-semibold"
                              >
                                Edit
                              </button>
                              <button 
                                onClick={() => handleDeleteTemplate(t.id)}
                                className="p-1.5 text-rose-400 hover:text-rose-300 rounded hover:bg-rose-500/10 transition-colors"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* VIEW: LAUNCH CAMPAIGN */}
            {view === 'campaigns' && (
              <div className="max-w-2xl mx-auto bg-slate-900/30 border border-slate-800 rounded-3xl p-8 space-y-8">
                <div className="text-center space-y-2">
                  <Play size={40} className="text-indigo-500 mx-auto" />
                  <h3 className="text-lg font-bold text-white uppercase tracking-wider">Compose & Launch Distribution</h3>
                  <p className="text-xs text-slate-400">Launch templates dynamically personalized to your entire active recipient directory.</p>
                </div>

                <form onSubmit={handleStartCampaign} className="space-y-6">
                  <div>
                    <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Campaign Name</label>
                    <input 
                      type="text" 
                      value={campName}
                      onChange={(e) => setCampName(e.target.value)}
                      className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-5 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                      placeholder="Q3 Newsletter Campaign"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-6">
                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Sender Connection</label>
                      <select 
                        value={campSenderId}
                        onChange={(e) => setCampSenderId(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-5 py-3 text-white focus:outline-none focus:border-indigo-500 text-sm"
                        required
                      >
                        <option value="">Select a sender connection</option>
                        {senders.map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Email Template</label>
                      <select 
                        value={campTemplateId}
                        onChange={(e) => setCampTemplateId(e.target.value)}
                        className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-5 py-3 text-white focus:outline-none focus:border-indigo-500 text-sm"
                        required
                      >
                        <option value="">Select a template</option>
                        {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </div>
                  </div>

                  {recipients.length === 0 ? (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs flex gap-2">
                      <AlertTriangle className="shrink-0" />
                      <span>Recipient list is empty. Go to the Directory to import CSV or add contacts.</span>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs flex justify-between items-center">
                      <span className="font-semibold">Ready to distribute!</span>
                      <span>Targeting {recipients.length} Recipient(s)</span>
                    </div>
                  )}

                  <button 
                    type="submit"
                    disabled={recipients.length === 0 || loading}
                    className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white font-semibold rounded-xl shadow-lg shadow-indigo-600/15 flex items-center justify-center gap-2 transition-all"
                  >
                    {loading ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
                    <span>{loading ? 'Launching Queue...' : 'Queue and Start Sending'}</span>
                  </button>
                </form>
              </div>
            )}

            {/* VIEW: GMAIL BULK DRAFTER */}
            {view === 'gmail-drafter' && (
              <div className="grid grid-cols-3 gap-8">
                {/* Method & Actions Column */}
                <div className="space-y-8">
                  {/* Mode selector panel */}
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Settings size={16} className="text-indigo-400" />
                      <span>Drafting Method</span>
                    </h3>

                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950/80 rounded-2xl border border-slate-850">
                      <button
                        type="button"
                        onClick={() => {
                          setGmailDrafterMethod('browser_link');
                          setErrorMsg('');
                        }}
                        className={`py-2.5 px-3 rounded-xl text-[10px] font-extrabold uppercase tracking-wider transition-all ${gmailDrafterMethod === 'browser_link' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                      >
                        One-Click Links
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGmailDrafterMethod('imap');
                          setErrorMsg('');
                        }}
                        className={`py-2.5 px-3 rounded-xl text-[10px] font-extrabold uppercase tracking-wider transition-all ${gmailDrafterMethod === 'imap' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                      >
                        IMAP Login
                      </button>
                    </div>

                    {gmailDrafterMethod === 'browser_link' ? (
                      <div className="space-y-4">
                        <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-2xl p-4 text-xs space-y-2 text-indigo-300">
                          <p className="font-bold flex items-center gap-1.5 uppercase tracking-wider text-[10px]">
                            <Sparkles size={14} className="text-yellow-400" />
                            <span>Zero-Config Drafting</span>
                          </p>
                          <p className="text-[11px] leading-relaxed text-slate-400">
                            Generates one-click compose buttons. Clicking them opens Gmail pre-filled with variables using your active web browser session. **No passwords, SSL settings, or certificate exceptions required!**
                          </p>
                        </div>

                        {gmailDrafterGeneratedLinks.length > 0 && (
                          <div className="space-y-4 pt-4 border-t border-slate-900">
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-extrabold">Generate Actions</span>
                              <button 
                                onClick={() => setGmailDrafterGeneratedLinks([])}
                                className="text-[9px] text-rose-400 hover:underline"
                              >
                                Clear links
                              </button>
                            </div>
                            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1 divide-y divide-slate-900">
                              {gmailDrafterGeneratedLinks.map((link, idx) => (
                                <div key={idx} className="pt-2.5 first:pt-0 flex justify-between items-center gap-3">
                                  <div className="min-w-0">
                                    <span className="text-xs font-bold text-white block truncate">{link.recipientName}</span>
                                    <span className="text-[10px] text-slate-500 font-mono block truncate">{link.recipientEmail}</span>
                                  </div>
                                  <a 
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => {
                                      const updated = [...gmailDrafterGeneratedLinks];
                                      updated[idx].clicked = true;
                                      setGmailDrafterGeneratedLinks(updated);
                                    }}
                                    className={`shrink-0 py-1.5 px-3 rounded-lg text-[10px] font-bold transition-all shadow-md flex items-center gap-1.5 ${link.clicked ? 'bg-slate-800 text-slate-400 border border-slate-700/50' : 'bg-purple-600 hover:bg-purple-500 text-white'}`}
                                  >
                                    <span>Draft</span>
                                    <ExternalLink size={10} />
                                  </a>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-6">
                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 text-xs space-y-2 text-amber-300">
                          <p className="font-bold flex items-center gap-1.5 uppercase tracking-wider text-[10px]">
                            <ShieldAlert size={14} className="text-amber-400" />
                            <span>Requires App Password</span>
                          </p>
                          <p className="text-[11px] leading-relaxed text-slate-400">
                            Writes drafts in the background directly inside your Gmail mailbox drafts folder. Requires creating a 16-character App Password on your Google account settings.
                          </p>
                        </div>

                        <form onSubmit={handleGmailDrafterConnect} className="space-y-4">
                          <div>
                            <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Gmail Address</label>
                            <input 
                              type="email" 
                              value={gmailDrafterEmail}
                              onChange={(e) => setGmailDrafterEmail(e.target.value)}
                              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                              placeholder="your.email@gmail.com"
                              required
                            />
                          </div>

                          <div>
                            <div className="flex justify-between items-center mb-2">
                              <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider">App Password</label>
                              <span className="text-[10px] text-amber-400 font-bold">Use App Password</span>
                            </div>
                            <input 
                              type="password" 
                              value={gmailDrafterAppPassword}
                              onChange={(e) => setGmailDrafterAppPassword(e.target.value)}
                              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                              placeholder="xxxx xxxx xxxx xxxx"
                              required
                            />
                            <p className="text-[9px] text-slate-500 leading-normal mt-2">Generate this in Google Account → Security → App Passwords.</p>
                          </div>

                          <button 
                            type="submit"
                            disabled={gmailDrafterConnectionStatus === 'connecting'}
                            className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-colors"
                          >
                            {gmailDrafterConnectionStatus === 'connecting' ? <RefreshCw size={14} className="animate-spin" /> : <Database size={14} />}
                            <span>{gmailDrafterConnectionStatus === 'connecting' ? 'Verifying Login...' : 'Connect to Gmail'}</span>
                          </button>
                        </form>

                        {/* Status panel */}
                        {gmailDrafterConnectionStatus !== 'idle' && (
                          <div className="pt-4 border-t border-slate-900 space-y-4">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-400">IMAP Status:</span>
                              <span className={`font-bold ${gmailDrafterConnectionStatus === 'success' ? 'text-emerald-400' : gmailDrafterConnectionStatus === 'failed' ? 'text-rose-400' : 'text-yellow-400'}`}>
                                {gmailDrafterConnectionStatus.toUpperCase()}
                              </span>
                            </div>

                            {gmailDrafterConnectionStatus === 'success' && (
                              <div className="space-y-2.5">
                                <div className="flex justify-between items-center bg-slate-950/40 border border-slate-800 p-3 rounded-xl text-xs">
                                  <span className="text-slate-400">Drafts Count in Gmail:</span>
                                  <span className="font-bold text-white font-mono">{gmailDrafterCount !== null ? gmailDrafterCount : 'Checking...'}</span>
                                </div>
                                <div className="flex gap-2">
                                  <button 
                                    onClick={handleGmailDrafterCount}
                                    className="flex-1 py-2 border border-slate-800 text-[10px] text-slate-300 font-bold rounded-lg hover:bg-slate-900/50"
                                  >
                                    Refresh Count
                                  </button>
                                  <button 
                                    onClick={handleGmailDrafterClear}
                                    className="flex-1 py-2 bg-rose-500/10 border border-rose-500/20 text-[10px] text-rose-400 font-bold rounded-lg hover:bg-rose-500/20"
                                  >
                                    Clear Drafts
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Job Configuration & Execution Column */}
                <div className="col-span-2 space-y-8">
                  <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Direct Draft Generation Campaign</h3>
                    
                    <form onSubmit={gmailDrafterMethod === 'browser_link' ? handleGmailDrafterGenerateLinks : handleGmailDrafterDraft} className="space-y-6">
                      <div className="grid grid-cols-2 gap-6">
                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Select Template</label>
                          <select 
                            value={gmailDrafterTemplateId}
                            onChange={(e) => setGmailDrafterTemplateId(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-indigo-500 text-sm"
                            required
                          >
                            <option value="">Choose template...</option>
                            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Sender Name Tag</label>
                          <input 
                            type="text"
                            value={gmailDrafterSenderName}
                            onChange={(e) => setGmailDrafterSenderName(e.target.value)}
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-sm"
                            placeholder="Admin Team"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Personalized message text (Tag: {`{message}`})</label>
                        <textarea 
                          value={gmailDrafterCustomMessage}
                          onChange={(e) => setGmailDrafterCustomMessage(e.target.value)}
                          className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-indigo-500 text-xs h-20"
                          placeholder="Your account has been fully prepared..."
                          required
                        />
                      </div>

                      {/* Recipient Selection list */}
                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs text-slate-400 font-bold uppercase tracking-wider">Select Recipients ({gmailDrafterSelectedRecipients.length} Selected)</label>
                          <button 
                            type="button"
                            onClick={() => {
                              if (gmailDrafterSelectedRecipients.length === recipients.length) {
                                setGmailDrafterSelectedRecipients([]);
                              } else {
                                setGmailDrafterSelectedRecipients(recipients.map(r => r.id.toString()));
                              }
                            }}
                            className="text-[10px] text-indigo-400 font-bold hover:underline"
                          >
                            {gmailDrafterSelectedRecipients.length === recipients.length ? 'Deselect All' : 'Select All'}
                          </button>
                        </div>

                        <div className="border border-slate-855 bg-slate-955/40 rounded-2xl p-4 max-h-44 overflow-y-auto divide-y divide-slate-900">
                          {recipients.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-2">No recipients in your database directory.</p>
                          ) : (
                            recipients.map((r, idx) => (
                              <label key={idx} className="flex items-center gap-3 py-2 cursor-pointer select-none text-xs">
                                <input 
                                  type="checkbox"
                                  checked={gmailDrafterSelectedRecipients.includes(r.id.toString())}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setGmailDrafterSelectedRecipients(prev => [...prev, r.id.toString()]);
                                    } else {
                                      setGmailDrafterSelectedRecipients(prev => prev.filter(id => id !== r.id.toString()));
                                    }
                                  }}
                                  className="w-4 h-4 rounded border-slate-800 accent-indigo-600"
                                />
                                <div className="flex-1 min-w-0">
                                  <span className="font-bold text-white block truncate">{r.name}</span>
                                  <span className="text-slate-500 text-[10px] font-mono block truncate">{r.email}</span>
                                </div>
                              </label>
                            ))
                          )}
                        </div>
                      </div>

                      {/* Queue launch button */}
                      <button 
                        type="submit"
                        disabled={(gmailDrafterMethod === 'imap' && gmailDrafterConnectionStatus !== 'success') || gmailDrafterSelectedRecipients.length === 0 || gmailDrafterIsDrafting}
                        className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/10 transition-all"
                      >
                        {gmailDrafterIsDrafting ? <RefreshCw size={16} className="animate-spin" /> : <Play size={16} />}
                        <span>
                          {gmailDrafterMethod === 'browser_link' 
                            ? 'Generate One-Click Compose Links' 
                            : (gmailDrafterIsDrafting ? 'Drafting Emails in Gmail...' : 'Generate and Write Drafts in Gmail')}
                        </span>
                      </button>
                    </form>
                  </div>

                  {/* Execution Logs (Only for IMAP method) */}
                  {gmailDrafterMethod === 'imap' && (gmailDrafterIsDrafting || gmailDrafterLogs.length > 0) && (
                    <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-4 flex flex-col">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full bg-indigo-500 ${gmailDrafterIsDrafting ? 'animate-pulse' : ''}`}></span>
                          <span>Draft Job Runner Stream</span>
                        </h4>
                        {gmailDrafterIsDrafting && (
                          <span className="text-[10px] font-mono text-indigo-400 font-bold">
                            {gmailDrafterProgress.current} / {gmailDrafterProgress.total} completed
                          </span>
                        )}
                      </div>

                      {/* Progress Bar */}
                      {gmailDrafterIsDrafting && (
                        <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-900">
                          <div 
                            className="bg-indigo-600 h-full transition-all duration-300 rounded-full shadow-lg shadow-indigo-600/20"
                            style={{ width: `${(gmailDrafterProgress.current / gmailDrafterProgress.total) * 100}%` }}
                          ></div>
                        </div>
                      )}

                      <div className="bg-slate-950 border border-slate-900 rounded-2xl p-4 h-40 overflow-y-auto font-mono text-[10px] space-y-1 scrollbar-thin text-slate-400">
                        {gmailDrafterLogs.map((log, idx) => (
                          <div key={idx} className="hover:bg-slate-900/20 py-0.5 rounded px-1 transition-colors">
                            {log}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* VIEW: LOGS & HISTORY */}
            {view === 'history' && (
              <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Email Distribution History</h3>
                  <button 
                    onClick={fetchHistory}
                    className="text-xs text-indigo-400 hover:text-indigo-300 font-bold"
                  >
                    Force Refresh
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-800 rounded-2xl bg-slate-950/40">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-900/50 text-slate-400 uppercase font-bold tracking-wider text-[10px] border-b border-slate-900">
                        <th className="px-6 py-4">Recipient</th>
                        <th className="px-6 py-4">Campaign</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4 text-center">Opens</th>
                        <th className="px-6 py-4 text-center">Clicks</th>
                        <th className="px-6 py-4 text-right">Sent Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/60">
                      {emailHistory.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="text-center py-10 text-slate-500">No sending history found.</td>
                        </tr>
                      ) : (
                        emailHistory.map((h, idx) => {
                          let badge = 'bg-slate-800 text-slate-400 border-slate-700/50';
                          if (h.status === 'delivered') badge = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
                          else if (h.status === 'opened') badge = 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20';
                          else if (h.status === 'clicked') badge = 'bg-purple-500/10 text-purple-400 border-purple-500/20';
                          else if (h.status === 'failed') badge = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
                          else if (h.status === 'sending') badge = 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20 animate-pulse';
                          
                          return (
                            <tr key={idx} className="hover:bg-slate-900/10">
                              <td className="px-6 py-4 font-medium">
                                <span className="text-white font-bold block">{h.recipient_name}</span>
                                <span className="text-slate-500 font-mono text-[10px]">{h.recipient_email}</span>
                              </td>
                              <td className="px-6 py-4 text-slate-300 font-semibold">{h.campaign_name}</td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-0.5 rounded border uppercase text-[9px] font-extrabold ${badge}`}>
                                  {h.status}
                                </span>
                                {h.error_message && (
                                  <span className="text-[10px] text-rose-400 font-mono block mt-1">{h.error_message}</span>
                                )}
                              </td>
                              <td className="px-6 py-4 text-center text-slate-300 font-bold font-mono">{h.open_count}</td>
                              <td className="px-6 py-4 text-center text-slate-300 font-bold font-mono">{h.click_count}</td>
                              <td className="px-6 py-4 text-right text-slate-500 font-mono text-[10px]">
                                {h.sent_at ? new Date(h.sent_at).toLocaleString() : 'Pending'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* VIEW: AUDIT LOGS */}
            {view === 'audit' && (
              <div className="bg-slate-900/30 border border-slate-800 rounded-3xl p-6 space-y-6">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">System Security Audit Logs</h3>
                
                <div className="overflow-x-auto border border-slate-800 rounded-2xl bg-slate-950/40 font-mono text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-900/50 text-slate-400 uppercase font-bold tracking-wider text-[10px] border-b border-slate-900">
                        <th className="px-6 py-4">User</th>
                        <th className="px-6 py-4">Action Event</th>
                        <th className="px-6 py-4">Event Details</th>
                        <th className="px-6 py-4 text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/60">
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan="4" className="text-center py-10 text-slate-500">No audit logs logged.</td>
                        </tr>
                      ) : (
                        auditLogs.map((l, idx) => (
                          <tr key={idx} className="hover:bg-slate-900/10 text-slate-300">
                            <td className="px-6 py-4 text-indigo-400 font-bold">@{l.username || 'System'}</td>
                            <td className="px-6 py-4">
                              <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-extrabold">
                                {l.action}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-slate-400 truncate max-w-sm" title={l.details}>
                              {l.details}
                            </td>
                            <td className="px-6 py-4 text-right text-slate-500 text-[10px]">
                              {new Date(l.timestamp).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        </main>
      </div>
    </div>
  );
}
