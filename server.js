const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const SCORES_FILE = path.join(__dirname, 'scores.json');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Ensure scores.json exists
function ensureScoresFile() {
  if (!fs.existsSync(SCORES_FILE)) {
    fs.writeFileSync(SCORES_FILE, JSON.stringify([]), 'utf8');
  }
}

function readScores() {
  ensureScoresFile();
  try {
    const data = fs.readFileSync(SCORES_FILE, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    return [];
  }
}

function writeScores(scores) {
  fs.writeFileSync(SCORES_FILE, JSON.stringify(scores, null, 2), 'utf8');
}

// POST /api/score — save a new score
app.post('/api/score', (req, res) => {
  const { result, obstacleCount, timeSeconds, playerName } = req.body;

  if (!result || !['win', 'lose'].includes(result)) {
    return res.status(400).json({ success: false, error: 'Invalid result' });
  }

  const scores = readScores();
  const newEntry = {
    id: uuidv4(),
    result,
    obstacleCount: obstacleCount || 0,
    timeSeconds: timeSeconds || 0,
    playerName: playerName || 'Anonymous',
    timestamp: new Date().toISOString()
  };

  scores.unshift(newEntry);
  writeScores(scores);

  res.json({ success: true, id: newEntry.id });
});

// GET /api/scores — retrieve last 20 scores
app.get('/api/scores', (req, res) => {
  const scores = readScores();
  res.json(scores.slice(0, 20));
});

// GET /api/stats — aggregate stats
app.get('/api/stats', (req, res) => {
  const scores = readScores();
  const totalGames = scores.length;
  const wins = scores.filter(s => s.result === 'win');
  const totalWins = wins.length;
  const winRate = totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : 0;
  const bestTime = wins.length > 0 ? Math.min(...wins.map(s => s.timeSeconds)) : null;

  res.json({ totalGames, totalWins, winRate, bestTime });
});

// Start server
app.listen(PORT, () => {
  console.log(`ElectroCharge running on http://localhost:${PORT}`);
});
