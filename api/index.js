const { URL } = require('url');
const { handleApi } = require('../server');

module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    await handleApi(req, res, url);
  } catch (err) {
    console.error('Vercel API error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: err.message || 'Terjadi kesalahan pada server.' }));
    }
  }
};
