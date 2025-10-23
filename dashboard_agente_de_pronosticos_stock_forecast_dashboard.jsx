import React, { useState, useEffect } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Area, AreaChart, Legend } from "recharts";
import { motion } from "framer-motion";

// shadcn/ui components placeholders (project should have these available)
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectItem } from "@/components/ui/select";

// StockForecastDashboard.jsx
// Single-file React component to serve as a UI for a forecasting & statistics agent.
// Tailwind CSS assumed. Uses recharts for visualizations and framer-motion for subtle animations.

// NOTE: This component is front-end only and simulates predictions locally. In production,
// replace the `mockPredict` function and data pipeline with calls to your forecasting agent API
// and to a real knowledge base / model service.

// --- Utilities --------------------------------------------------------------
function parseCSV(csvText) {
  const rows = csvText.trim().split(/\r?\n/).map((r) => r.split(","));
  const headers = rows.shift().map((h) => h.trim());
  return rows.map((r) => {
    const obj = {};
    r.forEach((cell, i) => (obj[headers[i]] = cell.trim()));
    return obj;
  });
}

function numeric(x) {
  const v = parseFloat(x);
  return Number.isFinite(v) ? v : null;
}

// Simple mock predictor (replace by real model call)
function mockPredict(series, horizon = 5, method = "ARIMA") {
  // compute last value and simple linear trend
  if (!series || series.length === 0) return [];
  const vals = series.map((d) => numeric(d.value)).filter((v) => v !== null);
  if (vals.length === 0) return [];
  const last = vals[vals.length - 1];
  const first = vals[0];
  const trend = (last - first) / Math.max(1, vals.length - 1);

  const preds = [];
  for (let i = 1; i <= horizon; i++) {
    // naive forecast: continue trend + small random noise
    const point = {
      date: `t+${i}`,
      value: +(last + trend * i + (Math.random() - 0.5) * (trend * 0.3)).toFixed(2),
      confLow: +(last + trend * i - Math.abs(trend) * 0.8).toFixed(2),
      confHigh: +(last + trend * i + Math.abs(trend) * 0.8).toFixed(2),
    };
    preds.push(point);
  }
  return preds;
}

// --- Main Component --------------------------------------------------------
export default function StockForecastDashboard() {
  const [rawCSV, setRawCSV] = useState("");
  const [seriesName, setSeriesName] = useState("PRICE");
  const [data, setData] = useState([]);
  const [prediction, setPrediction] = useState([]);
  const [horizon, setHorizon] = useState(7);
  const [method, setMethod] = useState("ARIMA");
  const [userRequest, setUserRequest] = useState("");
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [confidence, setConfidence] = useState(null);
  const [explainability, setExplainability] = useState("");

  useEffect(() => {
    // if rawCSV contains sample tag, parse
    if (rawCSV.trim().startsWith("date,")) {
      const parsed = parseCSV(rawCSV).map((r) => {
        return { date: r.date || r.Date || r.timestamp, value: numeric(r[seriesName] ?? r.value ?? r.price) };
      }).filter(d => d.value !== null);
      setData(parsed);
    }
  }, [rawCSV, seriesName]);

  function handleLoadSample() {
    // create mock sample price series
    const sample = [];
    const today = new Date();
    let price = 100;
    for (let i = 30; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      price = +(price + (Math.random() - 0.4) * 2.5).toFixed(2);
      sample.push({ date: d.toISOString().slice(0, 10), value: price });
    }
    setData(sample);
    setRawCSV("date,price\n" + sample.map(s => `${s.date},${s.value}`).join("\n"));
  }

  async function handlePredict() {
    setLoading(true);
    // Build input 'knowledge' summary for the agent from the series and userRequest
    const knowledge = {
      seriesSummary: {
        points: data.length,
        first: data[0]?.date ?? null,
        last: data[data.length - 1]?.date ?? null,
        lastValue: data[data.length - 1]?.value ?? null,
      },
      userRequest,
      method,
      horizon,
    };

    // record request to history
    setHistory((h) => [{ ts: new Date().toISOString(), request: userRequest, knowledge }, ...h].slice(0, 50));

    // simulate server prediction call
    await new Promise((r) => setTimeout(r, 500));
    const preds = mockPredict(data, horizon, method);
    setPrediction(preds);

    // simple confidence heuristic
    const conf = preds.length > 0 ? Math.max(0.2, 1 - Math.abs((preds[0].value - (data[data.length - 1]?.value ?? preds[0].value)) / Math.max(1, (data[data.length - 1]?.value ?? 1)))) : null;
    setConfidence(Math.round(conf * 100));

    // simple explainability
    setExplainability(
      `Se usó el método ${method} con horizonte ${horizon}. Tendencia histórica estimada: ${(data.length > 1 ? ((data[data.length - 1].value - data[0].value) / data.length).toFixed(4) : "0")}. Confianza estimada: ${Math.round(conf * 100)}%`,
    );

    setLoading(false);
  }

  function handleUploadCSVFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setRawCSV(String(ev.target.result));
    };
    reader.readAsText(file);
  }

  return (
    <div className="p-6 h-full min-h-screen bg-slate-50">
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Agente de Pronósticos y Estadísticas — Stock Market</h1>
          <p className="text-sm text-slate-600">Sube series, solicita predicciones y obtén resultados con explicaciones y confianza.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleLoadSample}>Cargar ejemplo</Button>
          <label className="inline-flex items-center gap-2">
            <input type="file" accept=".csv" onChange={handleUploadCSVFile} className="hidden" />
            <Button>Subir CSV</Button>
          </label>
        </div>
      </header>

      <main className="grid grid-cols-12 gap-6">
        <section className="col-span-4 space-y-4">
          <Card>
            <CardContent>
              <h2 className="text-lg font-medium">Entrada — Base de conocimiento</h2>
              <p className="text-sm text-slate-500 mb-2">Pega CSV (date,value) o arranca con el ejemplo. También selecciona la columna de valor si es necesario.</p>

              <div className="space-y-2">
                <Input value={seriesName} onChange={(e) => setSeriesName(e.target.value)} placeholder="Nombre de la columna de valor (p.ej. price, value)" />
                <textarea value={rawCSV} onChange={(e) => setRawCSV(e.target.value)} rows={8} className="w-full p-2 rounded border" placeholder={`date,price\n2025-10-01,123.45`} />

                <div className="flex gap-2 mt-2">
                  <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                    <SelectItem value="ARIMA">ARIMA (demo)</SelectItem>
                    <SelectItem value="Prophet">Prophet (demo)</SelectItem>
                    <SelectItem value="RNN">RNN (demo)</SelectItem>
                  </Select>
                  <Input type="number" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className="w-28" />
                </div>

                <div className="mt-3">
                  <h3 className="text-sm font-medium">Solicitud del usuario</h3>
                  <Input value={userRequest} onChange={(e) => setUserRequest(e.target.value)} placeholder="Ej: 'Predecir el precio de cierre a 7 días y explicar factores'" />
                </div>

                <div className="flex gap-2 mt-3">
                  <Button onClick={handlePredict} disabled={loading || data.length === 0}>{loading ? 'Analizando...' : 'Generar predicción'}</Button>
                  <Button variant="secondary" onClick={() => { setPrediction([]); setExplainability(""); setConfidence(null); }}>Limpiar</Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <h2 className="text-lg font-medium">Historial de solicitudes</h2>
              <div className="mt-2 max-h-56 overflow-auto text-sm">
                {history.length === 0 ? <div className="text-slate-500">Sin historial aún.</div> : (
                  history.map((h, i) => (
                    <div key={i} className="mb-2 p-2 rounded border">
                      <div className="text-xs text-slate-500">{new Date(h.ts).toLocaleString()}</div>
                      <div className="font-medium">{h.request}</div>
                      <div className="text-xs text-slate-400">Puntos: {h.knowledge.seriesSummary.points}</div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="col-span-8 space-y-4">
          <Card>
            <CardContent>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-medium">Visualización</h2>
                  <p className="text-sm text-slate-500">Serie original y predicción (con intervalo de confianza).</p>
                </div>
                <div className="text-sm text-slate-600">Confianza: {confidence ?? "—"}%</div>
              </div>

              <div style={{ height: 360 }} className="mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={[...data, ...prediction].map((d, idx) => ({ ...d, index: idx }))}>
                    <defs>
                      <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopOpacity={0.8} />
                        <stop offset="95%" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" minTickGap={20} />
                    <YAxis />
                    <Tooltip />
                    <Area type="monotone" dataKey="value" strokeWidth={2} strokeOpacity={0.9} fillOpacity={0.2} />
                    {/* show confidence band using confLow/confHigh if present */}
                    {prediction.length > 0 && (
                      <Line type="monotone" dataKey="value" strokeWidth={2} dot={false} />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 p-3 bg-white rounded shadow-sm">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="font-medium">Salida — Predicción</h3>
                    <p className="text-sm text-slate-500">Los puntos junto con los intervalos se muestran en la gráfica y en la tabla.</p>
                  </div>
                  <div>
                    <Button onClick={() => { navigator.clipboard?.writeText(JSON.stringify({ prediction, explainability, confidence }, null, 2)); }}>Copiar JSON</Button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-4">
                  <div>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500"><th>Horizon</th><th>Predicción</th><th>Intervalo</th></tr>
                      </thead>
                      <tbody>
                        {prediction.map((p, i) => (
                          <tr key={i} className="border-t"><td>{p.date}</td><td>{p.value}</td><td>{p.confLow} — {p.confHigh}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <h4 className="font-medium">Explicación</h4>
                    <div className="text-sm text-slate-600 mt-2 whitespace-pre-line">{explainability || "No hay explicación disponible."}</div>

                    <div className="mt-3">
                      <h5 className="text-sm font-medium">Metadatos</h5>
                      <div className="text-xs text-slate-500 mt-1">Method: {method}</div>
                      <div className="text-xs text-slate-500">Horizon: {horizon}</div>
                      <div className="text-xs text-slate-500">Data points: {data.length}</div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <h2 className="text-lg font-medium">Controles Avanzados & Export</h2>
              <div className="flex gap-3 items-center mt-3">
                <Button onClick={() => { const csv = rawCSV || (data.length ? "date,value\n" + data.map(d => `${d.date},${d.value}`).join('\n') : ''); const blob = new Blob([csv], { type: 'text/csv' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'series.csv'; a.click(); URL.revokeObjectURL(url); }}>Exportar CSV</Button>
                <Button onClick={() => { const json = JSON.stringify({ data, prediction, explainability, confidence }, null, 2); const blob = new Blob([json], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'forecast.json'; a.click(); URL.revokeObjectURL(url); }}>Exportar JSON</Button>
                <div className="text-sm text-slate-500">Integraciones: API REST, Webhooks, Conector a knowledge base (pendiente).</div>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      <footer className="mt-6 text-xs text-slate-400">Tip: enlaza este dashboard con tu servicio de modelos para producir predicciones reales y agrega logging de explicación (SHAP / LIME) en el backend.</footer>
    </div>
  );
}
