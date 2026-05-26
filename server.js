const express = require('express');
const cors = require('cors');
const { default: YahooFinance } = require('yahoo-finance2');
const NodeCache = require('node-cache');
const path = require('path');

const app = express();
const cache = new NodeCache({ stdTTL: 30 });
const yf = new YahooFinance();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SYMBOLS = [...new Set([
  'AAPL','MSFT','NVDA','GOOGL','GOOG','AMZN','META','TSLA','AVGO','ORCL',
  'BRK-B','JPM','V','MA','BAC','WFC','GS','MS','AXP','BLK','SCHW','C','USB','PNC','TFC','COF','AIG','MET','PRU','ALL',
  'UNH','JNJ','LLY','ABBV','MRK','TMO','ABT','DHR','PFE','AMGN','BSX','SYK','ISRG','GILD','VRTX','REGN','ZTS','HCA','CVS','CI',
  'WMT','PG','KO','PEP','COST','MCD','PM','MO','CL','KMB','GIS','K','HSY','MDLZ','STZ','TAP','SJM','CPB','CAG','HRL',
  'HD','LOW','TGT','NKE','SBUX','TJX','BKNG','MAR','HLT','DRI','YUM','CMG','LULU','RH','ROST','DLTR','DG','EBAY','ETSY',
  'CRM','ADBE','AMD','INTC','QCOM','TXN','AMAT','LRCX','KLAC','MU','MRVL','NXPI','ON','MPWR','ANSS','CDNS','SNPS','FTNT','PANW',
  'NOW','WDAY','TEAM','ZM','DDOG','SNOW','PLTR','PATH','MDB','NET','CFLT','HUBS','BILL','SMAR','ZS','OKTA','CRWD','S',
  'NFLX','DIS','CMCSA','T','VZ','CHTR','PARA','WBD','FOX','FOXA','SIRI','NWSA','MTCH','IAC',
  'GE','HON','CAT','DE','UPS','FDX','LMT','RTX','NOC','GD','BA','MMM','EMR','ETN','PH','ROK','ITW','DOV','AME',
  'ODFL','JBHT','CHRW','EXPD','XPO',
  'XOM','CVX','COP','EOG','SLB','MPC','PSX','VLO','OXY','HES','DVN','HAL','BKR','KMI','WMB','OKE','LNG',
  'LIN','APD','SHW','FCX','NEM','NUE','STLD','VMC','MLM','CF','MOS','IFF','PPG','ALB',
  'PLD','AMT','EQIX','CCI','PSA','WELL','AVB','EQR','VTR','ARE','BXP','SPG','O','VICI',
  'NEE','DUK','SO','D','AEP','EXC','XEL','SRE','ETR','WEC','DTE','PPL','CMS','AES','PEG',
  'SPY','QQQ','IWM','DIA','VTI','VOO','VEA','VWO','GLD','SLV','TLT','HYG','LQD',
  'XLF','XLK','XLV','XLE','XLI','XLP','XLU','ARKK','SOXX','SMH',
  'BTC-USD','ETH-USD','BNB-USD','SOL-USD','XRP-USD','ADA-USD','AVAX-USD','DOGE-USD','DOT-USD','MATIC-USD',
  'COIN','MSTR','RIOT','MARA',
  'SHOP','SQ','PYPL','AFRM','SOFI','HOOD',
  'UBER','LYFT','ABNB','DASH','RBLX','U','SNAP','PINS','RDDT',
  'RIVN','LCID','NIO','LI','XPEV',
  'DKNG','PENN','MGM','WYNN','LVS','CZR',
  'GME','AMC','BB','NOK',
])];

async function fetchQuote(symbol) {
  try {
    const q = await yf.quote(symbol);
    return {
      symbol: q.symbol,
      shortName: q.shortName || q.longName || symbol,
      regularMarketPrice: q.regularMarketPrice ?? null,
      regularMarketChange: q.regularMarketChange ?? null,
      regularMarketChangePercent: q.regularMarketChangePercent ?? null,
      regularMarketVolume: q.regularMarketVolume ?? null,
      regularMarketOpen: q.regularMarketOpen ?? null,
      regularMarketDayHigh: q.regularMarketDayHigh ?? null,
      regularMarketDayLow: q.regularMarketDayLow ?? null,
      regularMarketPreviousClose: q.regularMarketPreviousClose ?? null,
      fiftyTwoWeekHigh: q.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: q.fiftyTwoWeekLow ?? null,
      marketCap: q.marketCap ?? null,
      trailingPE: q.trailingPE ?? null,
      trailingAnnualDividendRate: q.trailingAnnualDividendRate ?? null,
      quoteType: q.quoteType ?? 'EQUITY',
    };
  } catch (err) {
    console.error(`Error fetching ${symbol}:`, err.message);
    return null;
  }
}

async function fetchBatch(symbols, batchSize = 10) {
  const results = [];
  for (let i = 0; i < symbols.length; i += batchSize) {
    const batch = symbols.slice(i, i + batchSize);
    const settled = await Promise.allSettled(batch.map(fetchQuote));
    settled.forEach(r => { if (r.status === 'fulfilled' && r.value) results.push(r.value); });
    if (i + batchSize < symbols.length) await new Promise(r => setTimeout(r, 200));
  }
  return results;
}

app.get('/api/quotes', async (req, res) => {
  const cached = cache.get('all_quotes');
  if (cached) return res.json(cached);
  try {
    const quotes = await fetchBatch(SYMBOLS);
    cache.set('all_quotes', quotes, 60);
    res.json(quotes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/quote/:symbol', async (req, res) => {
  const sym = req.params.symbol.toUpperCase();
  const cached = cache.get(`quote_${sym}`);
  if (cached) return res.json(cached);
  const quote = await fetchQuote(sym);
  if (!quote) return res.status(404).json({ error: 'Not found' });
  cache.set(`quote_${sym}`, quote);
  res.json(quote);
});

app.get('/api/search/:query', async (req, res) => {
  try {
    const results = await yf.search(req.params.query);
    const quotes = (results.quotes || []).slice(0, 8).map(q => ({
      symbol: q.symbol,
      shortName: q.shortName || q.longName || q.symbol,
      quoteType: q.quoteType,
    }));
    res.json(quotes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/chart/:symbol', async (req, res) => {
  const sym = req.params.symbol.toUpperCase();
  const period = req.query.period || '1d';
  const interval = req.query.interval || '5m';
  const cacheKey = `chart_${sym}_${period}`;
  const cached = cache.get(cacheKey);
  if (cached) return res.json(cached);
  try {
    const periodMap = {
      '1d': new Date(Date.now() - 86400000),
      '5d': new Date(Date.now() - 5 * 86400000),
      '1mo': new Date(Date.now() - 30 * 86400000),
      '3mo': new Date(Date.now() - 90 * 86400000),
      '1y':  new Date(Date.now() - 365 * 86400000),
    };
    const chart = await yf.chart(sym, { period1: periodMap[period] || periodMap['1d'], interval });
    const prices = (chart.quotes || [])
      .filter(q => q.close != null)
      .map(q => ({ t: new Date(q.date).getTime(), p: q.close }));
    cache.set(cacheKey, prices, 60);
    res.json(prices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/indices', async (req, res) => {
  const cached = cache.get('indices');
  if (cached) return res.json(cached);
  try {
    const INDEX_SYMS = ['^GSPC', '^IXIC', '^DJI', '^RUT', '^VIX'];
    const results = await Promise.allSettled(INDEX_SYMS.map(fetchQuote));
    const indices = results.map(r => r.status === 'fulfilled' ? r.value : null).filter(Boolean);
    cache.set('indices', indices, 30);
    res.json(indices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/news/:symbol?', async (req, res) => {
  const sym = req.params.symbol || 'SPY';
  const cached = cache.get(`news_${sym}`);
  if (cached) return res.json(cached);
  try {
    const results = await yf.search(sym, { newsCount: 10, quotesCount: 0 });
    const news = (results.news || []).map(n => ({
      title: n.title,
      publisher: n.publisher,
      link: n.link,
      providerPublishTime: n.providerPublishTime,
    }));
    cache.set(`news_${sym}`, news, 300);
    res.json(news);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI proxy — Node 18 has fetch built in, no extra lib needed
app.post('/api/ai', async (req, res) => {
  const { messages, system } = req.body;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in Railway Variables' });
  }
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        system,
        messages,
      }),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('AI proxy error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Stockr running on port ${PORT} | ${SYMBOLS.length} symbols`));
