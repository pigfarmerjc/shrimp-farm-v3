import express from 'express';

const router = express.Router();
const weatherCache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000;

function mapWmoDesc(code) {
  if (code === 0) return '晴朗无云';
  if (code >= 1 && code <= 3) return '晴间多云';
  if (code >= 45 && code <= 48) return '大雾能见度低';
  if (code >= 51 && code <= 55) return '毛毛细雨';
  if (code >= 61 && code <= 67) return '阵雨降雨';
  if (code >= 80 && code <= 82) return '短时强降雨';
  if (code >= 95) return '雷阵雨';
  return '多云';
}

function buildAdvice(current) {
  const temp = Number(current.temperature_2m);
  const pressure = Number(current.surface_pressure);
  const code = Number(current.weather_code);
  const precip = Number(current.precipitation || 0);
  const wind = Number(current.wind_speed_10m || 0);

  const isRain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 || precip > 1.5;

  if (pressure < 1005 || isRain) {
    return {
      riskLevel: 'high',
      riskLabel: '高风险',
      headline: `气压 ${Math.round(pressure)}hPa 且有降雨信号：下午减料 3～5 成，提前全开增氧机`,
      advices: [
        '暴雨或低气压期间减少或暂停投喂，避免残饵耗氧败水。',
        '叶轮与底部微孔增氧机联动开启，重点巡查黎明前后是否浮头。',
        '强降雨后及时排掉表层淡水，必要时泼洒维生素 C 抗应激。'
      ]
    };
  }
  if (temp >= 33) {
    return {
      riskLevel: 'medium',
      riskLabel: '中风险',
      headline: `高温 ${temp.toFixed(1)}°C：避开正午投喂，适当减料 10% 并防热分层`,
      advices: [
        '把投喂集中在清晨与傍晚凉爽时段，午后少扰动水体。',
        '加高水位至 1.8 米以上，夜间保证充足增氧。'
      ]
    };
  }
  return {
    riskLevel: 'low',
    riskLabel: '低风险',
    headline: `${mapWmoDesc(code)} · 气压 ${Math.round(pressure)}hPa：气候平稳，按计划正常投喂`,
    advices: [
      '摄食与长肉窗口良好，根据料台 2～3 小时吃光情况稳步微调料量。',
      '蜕壳集中期适当补钙镁稳水，降低软壳损耗。'
    ]
  };
}

router.get('/weather', async (req, res) => {
  const lat = Number(req.query.lat ?? 30.86).toFixed(2);
  const lon = Number(req.query.lon ?? 120.09).toFixed(2);
  const key = `${lat},${lon}`;
  const cached = weatherCache.get(key);

  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return res.json({ ...cached.data, cached: true });
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,surface_pressure,weather_code,wind_speed_10m,precipitation&wind_speed_unit=ms&timezone=auto`;
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`Open-Meteo status ${r.status}`);
    const json = await r.json();
    const cur = json?.current;
    if (!cur) throw new Error('Empty weather payload');

    const guidance = buildAdvice(cur);
    const payload = {
      temp: cur.temperature_2m,
      humidity: cur.relative_humidity_2m,
      pressure: cur.surface_pressure,
      weatherCode: cur.weather_code,
      weatherDesc: mapWmoDesc(cur.weather_code),
      windSpeed: cur.wind_speed_10m,
      precipitation: cur.precipitation,
      ...guidance,
      fetchedAt: new Date().toISOString()
    };
    weatherCache.set(key, { ts: Date.now(), data: payload });
    res.json({ ...payload, cached: false });
  } catch (err) {
    if (cached) {
      return res.json({ ...cached.data, cached: true, stale: true });
    }
    res.status(502).json({ error: `气象服务暂不可用：${err.message}` });
  }
});

export default router;
