const ALLOWED_SYMBOLS = new Set(['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'TSLA', 'META', 'NFLX', 'BTCUSD', 'ETHUSD']);

exports.handler = async (event) => {
  const token = process.env.FINNHUB_API_KEY;
  if (!token) return respond(503, { error: 'Market data is not configured.' });

  const symbols = (event.queryStringParameters?.symbols || 'AAPL,MSFT,NVDA,AMZN,GOOGL')
    .split(',').map((value) => value.trim().toUpperCase())
    .filter((symbol) => ALLOWED_SYMBOLS.has(symbol)).slice(0, 5);
  const requested = symbols.length ? symbols : ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL'];

  try {
    const quotes = await Promise.all(requested.map(async (symbol) => {
      const upstream = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(token)}`);
      if (!upstream.ok) throw new Error(`Finnhub responded with ${upstream.status}`);
      return [symbol, await upstream.json()];
    }));
    return respond(200, { quotes: Object.fromEntries(quotes), updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error('Finnhub request failed:', error.message);
    return respond(502, { error: 'Market data is temporarily unavailable.' });
  }
};

function respond(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30, s-maxage=60' }, body: JSON.stringify(body) };
}
