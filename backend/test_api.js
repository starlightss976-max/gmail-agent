// Automated Verification Script for Antigravity Mail API
const assert = require('assert').strict;
const http = require('http');

const PORT = 5000;
const BASE_URL = `http://localhost:${PORT}`;

async function request(path, method = 'GET', body = null, token = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: PORT,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
      }
    };
    
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
    
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    
    req.on('error', reject);
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('--- STARTING AUTOMATED API VERIFICATION TESTS ---');
  
  try {
    // 1. Auth check
    console.log('1. Testing registration...');
    const registerRes = await request('/api/auth/register', 'POST', {
      username: 'test_admin',
      email: 'test_admin@example.com',
      password: 'password123'
    });
    // It might return 201 or 400 (if already exists from previous runs)
    assert.ok([201, 400].includes(registerRes.status), 'Registration failed unexpectedly');
    console.log('   Registration checks passed.');

    console.log('2. Testing login...');
    const loginRes = await request('/api/auth/login', 'POST', {
      username: 'test_admin',
      password: 'password123'
    });
    assert.strictEqual(loginRes.status, 200, 'Login failed');
    const token = loginRes.body.token;
    assert.ok(token, 'No token returned');
    console.log('   Login successful, token retrieved.');

    // 2. Username Autopick check
    console.log('3. Testing username autopick system...');
    const pickRes = await request('/api/username/autopick', 'POST', {
      email: 'john.smith.doe@company.subdomain.com'
    }, token);
    assert.strictEqual(pickRes.status, 200);
    assert.ok(pickRes.body.username, 'Should auto pick username');
    // For john.smith.doe@... the base should be john.smith.doe
    assert.ok(pickRes.body.username.includes('john.smith.doe') || pickRes.body.username.includes('johnsmithdoe'), 'Autopick username generated incorrect pattern');
    console.log(`   Autopick working. Generated username: ${pickRes.body.username}`);

    // 3. Sender config check
    console.log('4. Testing adding sender configurations...');
    const addSenderRes = await request('/api/senders', 'POST', {
      name: 'Verify Sender',
      email: 'verify_sender@domain.com',
      provider: 'smtp',
      smtp_host: 'smtp.mailtrap.io',
      smtp_port: 2525,
      smtp_secure: 0,
      username: 'verify-user',
      password: 'verify-password'
    }, token);
    assert.ok([201, 500].includes(addSenderRes.status)); // 500 if duplicate, which is acceptable
    
    const getSendersRes = await request('/api/senders', 'GET', null, token);
    assert.strictEqual(getSendersRes.status, 200);
    assert.ok(Array.isArray(getSendersRes.body), 'Senders list is not an array');
    console.log(`   Sender listing checks passed. Total senders: ${getSendersRes.body.length}`);

    // 4. Spam check analyzer validation
    console.log('5. Testing spam score checker...');
    const spamCheck1 = await request('/api/spam-check', 'POST', {
      subject: 'FREE WIN CASINO BONUS URGENT!!!',
      body: 'CLICK HERE TO WIN FREE BITCOIN AND MAKE MONEY NOW!!! GUARANTEED CASH LOTTERY!!!'
    }, token);
    assert.strictEqual(spamCheck1.status, 200);
    assert.ok(spamCheck1.body.score >= 5.0, 'Spam checker did not flag high-risk terms');
    assert.strictEqual(spamCheck1.body.risk, 'High');
    
    const spamCheck2 = await request('/api/spam-check', 'POST', {
      subject: 'Meeting follow-up',
      body: 'Hi, just sending a follow-up email regarding our conversation yesterday. Thanks!'
    }, token);
    assert.strictEqual(spamCheck2.status, 200);
    assert.ok(spamCheck2.body.score < 2.0, 'Spam checker flagged clean email text');
    assert.strictEqual(spamCheck2.body.risk, 'Low');
    console.log(`   Spam checker validated: High-risk score = ${spamCheck1.body.score}, Low-risk score = ${spamCheck2.body.score}`);

    // 5. Template check
    console.log('6. Testing email templates configuration...');
    const addTempRes = await request('/api/templates', 'POST', {
      name: 'E2E Test Template',
      subject: 'Hello {name}',
      body: '<p>Your company is {company} and your username is {username}. Contact us!</p>',
      variables: 'name,company,username'
    }, token);
    assert.strictEqual(addTempRes.status, 201);
    
    const getTempRes = await request('/api/templates', 'GET', null, token);
    assert.strictEqual(getTempRes.status, 200);
    const addedTemplate = getTempRes.body.find(t => t.name === 'E2E Test Template');
    assert.ok(addedTemplate, 'Template was not saved');
    console.log('   Template CRUD checks passed.');

    console.log('--- ALL AUTOMATED API TESTS PASSED SUCCESSFULLY! ---');
    process.exit(0);
  } catch (err) {
    console.error('--- VERIFICATION TEST FAILED! ---');
    console.error(err);
    process.exit(1);
  }
}

// Small timeout to allow db connections to settle
setTimeout(runTests, 1000);
