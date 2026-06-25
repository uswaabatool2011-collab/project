const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const Docker = require('dockerode');

const app = express();
const docker = new Docker();
const PORT = 3000;
const JWT_SECRET = 'hacklab_secret_key_change_this_later';
const USERS_FILE = path.join(__dirname, 'users.json');

app.use(cors());
app.use(express.json());

function loadUsers() {
  if (!fs.existsSync(USERS_FILE)) return {};
  return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

// REGISTER
app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password)
    return res.status(400).json({ error: 'All fields required' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Password too short' });
  const users = loadUsers();
  if (users[username])
    return res.status(400).json({ error: 'Username already taken' });
  const hashed = await bcrypt.hash(password, 10);
  users[username] = { email, password: hashed, createdAt: new Date() };
  saveUsers(users);
  const token = jwt.sign({ username, email }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, username, email });
});

// LOGIN
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'All fields required' });
  const users = loadUsers();
  if (!users[username])
    return res.status(400).json({ error: 'User not found' });
  const valid = await bcrypt.compare(password, users[username].password);
  if (!valid)
    return res.status(400).json({ error: 'Invalid password' });
  const token = jwt.sign({ username, email: users[username].email }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, username, email: users[username].email });
});

// VERIFY TOKEN
app.get('/api/verify', (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    res.json({ valid: true, username: decoded.username });
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
});

const userContainers = {};
const CONTAINER_TIMEOUT = 30 * 60 * 1000;
const VULN_ROOMS = ['linux-fundamentals', 'privilege-escalation', 'ctf-beginner'];

function scheduleContainerStop(username) {
  if (userContainers[username]?.timer) {
    clearTimeout(userContainers[username].timer);
  }
  userContainers[username].timer = setTimeout(async () => {
    try {
      console.log(`Auto-stopping containers for ${username}`);
      const { containerId, vulnContainerId } = userContainers[username];
      const container = docker.getContainer(containerId);
      await container.stop().catch(() => {});
      if (vulnContainerId) {
        const vulnContainer = docker.getContainer(vulnContainerId);
        await vulnContainer.stop().catch(() => {});
      }
      delete userContainers[username];
      console.log(`Containers stopped for ${username}`);
    } catch (err) {
      console.error(`Failed to auto-stop containers for ${username}:`, err.message);
      delete userContainers[username];
    }
  }, CONTAINER_TIMEOUT);
}

function getFreePort(usedPorts, start) {
  let port = start;
  while (usedPorts.includes(port)) port++;
  return port;
}

// START MACHINE
app.get('/api/start-machine', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Not logged in' });

  let username;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    username = decoded.username;
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }

  try {
    // If user already has a container, return its URL
    if (userContainers[username]) {
      const existing = userContainers[username];
      scheduleContainerStop(username);
      return res.json({
        url: `http://localhost:${existing.port}`,
        port: existing.port,
        vulnPort: existing.vulnPort || null,
        vulnIP: existing.vulnIP || null,
        vulnWeb: existing.vulnPort ? `http://localhost:${existing.vulnPort + 1}` : null
      });
    }

    const roomId = req.query.room || 'default';
    const isVulnRoom = VULN_ROOMS.includes(roomId);

    const usedPorts = Object.values(userContainers).flatMap(c =>
      [c.port, c.vulnPort, c.vulnPort ? c.vulnPort + 1 : null].filter(Boolean)
    );

    const kaliPort = getFreePort(usedPorts, 7700);
    usedPorts.push(kaliPort);

    const kaliContainer = await docker.createContainer({
      Image: 'hacklab-kali',
      name: `hacklab-kali-${username}-${Date.now()}`,
      ExposedPorts: { '7681/tcp': {} },
      HostConfig: {
        PortBindings: { '7681/tcp': [{ HostPort: String(kaliPort) }] },
        AutoRemove: true,
      }
    });
    await kaliContainer.start();

    let vulnPort = null;
    let vulnContainerId = null;
    let vulnIP = null;

    if (isVulnRoom) {
      vulnPort = getFreePort(usedPorts, 7800);
      usedPorts.push(vulnPort);
      usedPorts.push(vulnPort + 1);

      const vulnContainer = await docker.createContainer({
        Image: 'hacklab-vuln',
        name: `hacklab-vuln-${username}-${Date.now()}`,
        ExposedPorts: { '22/tcp': {}, '80/tcp': {} },
        HostConfig: {
          PortBindings: {
            '22/tcp': [{ HostPort: String(vulnPort) }],
            '80/tcp': [{ HostPort: String(vulnPort + 1) }]
          },
          AutoRemove: true,
        }
      });
      await vulnContainer.start();
      vulnContainerId = vulnContainer.id;

      // Get internal Docker IP of vuln container
      await new Promise(r => setTimeout(r, 1500));
      const vulnInfo = await vulnContainer.inspect();
      vulnIP = vulnInfo.NetworkSettings.Networks?.bridge?.IPAddress || null;
    }

    userContainers[username] = {
      containerId: kaliContainer.id,
      vulnContainerId,
      port: kaliPort,
      vulnPort,
      vulnIP,
      timer: null
    };

    scheduleContainerStop(username);

    await new Promise(r => setTimeout(r, 2000));

    res.json({
      url: `http://localhost:${kaliPort}`,
      port: kaliPort,
      vulnPort,
      vulnIP,
      vulnWeb: vulnPort ? `http://localhost:${vulnPort + 1}` : null
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to start container: ' + err.message });
  }
});

// STOP MACHINE
app.get('/api/stop-machine', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Not logged in' });

  let username;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    username = decoded.username;
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }

  try {
    if (userContainers[username]) {
      const { containerId, vulnContainerId, timer } = userContainers[username];
      if (timer) clearTimeout(timer);
      const container = docker.getContainer(containerId);
      await container.stop().catch(() => {});
      if (vulnContainerId) {
        const vulnContainer = docker.getContainer(vulnContainerId);
        await vulnContainer.stop().catch(() => {});
      }
      delete userContainers[username];
    }
    res.json({ stopped: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to stop container' });
  }
});

app.listen(PORT, () => {
  console.log(`HackLab server running at http://localhost:${PORT}`);
});