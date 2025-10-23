import React, { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card.jsx";
import { Button } from "@/components/ui/button.jsx";
import { Input } from "@/components/ui/input.jsx";
import ComparisonDashboard from "@/components/ComparisonDashboard.jsx";
import { parseCSV, asNumber } from "@/lib/series.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.jsx";

function mockPredict(series, horizon = 5) {
  if (!Array.isArray(series) || series.length === 0) return [];
  const numericValues = series
    .map((item) => asNumber(item.value))
    .filter((value) => value !== null);
  if (numericValues.length === 0) return [];

  const first = numericValues[0];
  const last = numericValues[numericValues.length - 1];
  const trend = (last - first) / Math.max(1, numericValues.length - 1);

  return Array.from({ length: horizon }).map((_, idx) => {
    const step = idx + 1;
    const central = last + trend * step;
    const noise = (Math.random() - 0.5) * Math.abs(trend) * 0.3;
    const value = Number.parseFloat((central + noise).toFixed(2));
    const band = Math.abs(trend) * 0.8;
    return {
      date: `t+${step}`,
      value,
      confLow: Number.parseFloat((central - band).toFixed(2)),
      confHigh: Number.parseFloat((central + band).toFixed(2)),
    };
  });
}

export default function App() {
  const [activeView, setActiveView] = useState("forecast");
  const [rawCSV, setRawCSV] = useState("");
  const [seriesKey, setSeriesKey] = useState("price");
  const [data, setData] = useState([]);
  const [prediction, setPrediction] = useState([]);
  const [predictionSnapshot, setPredictionSnapshot] = useState(null);
  const [horizon, setHorizon] = useState(7);
  const [method, setMethod] = useState("ARIMA");
  const [userRequest, setUserRequest] = useState("");
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [confidence, setConfidence] = useState(null);
  const [explanation, setExplanation] = useState("");

  const candidateColumns = useMemo(() => {
    const parsed = parseCSV(rawCSV);
    if (parsed.length === 0) return [];
    return Object.keys(parsed[0]);
  }, [rawCSV]);

  useEffect(() => {
    const parsed = parseCSV(rawCSV);
    if (parsed.length === 0) {
      setData([]);
      return;
    }

    const normalisedKey = seriesKey.toLowerCase();
    const fallbackKey = candidateColumns.find((key) => key !== "date") ?? normalisedKey;

    const series = parsed
      .map((row) => {
        const value = asNumber(row[normalisedKey] ?? row[fallbackKey]);
        const dateValue = row.date ?? row.timestamp ?? row.time ?? "";
        return {
          date: dateValue || "",
          value,
        };
      })
      .filter((item) => item.value !== null);

    setData(series);
  }, [rawCSV, seriesKey, candidateColumns]);

  function handleLoadSample() {
    const today = new Date();
    let price = 100;
    const sample = Array.from({ length: 30 }).map((_, idx) => {
      const day = new Date(today);
      day.setDate(today.getDate() - (29 - idx));
      price = Number.parseFloat((price + (Math.random() - 0.4) * 2.2).toFixed(2));
      return {
        date: day.toISOString().slice(0, 10),
        value: price,
      };
    });
    const csv = ["date,price", ...sample.map((item) => `${item.date},${item.value}`)].join("\n");
    setRawCSV(csv);
  }

  async function handlePredict() {
    if (data.length === 0) return;
    setLoading(true);

    const createdAt = new Date().toISOString();
    const summary = {
      points: data.length,
      firstDate: data[0]?.date ?? null,
      lastDate: data[data.length - 1]?.date ?? null,
      lastValue: data[data.length - 1]?.value ?? null,
    };

      setHistory((prev) =>
        [
          {
            id: `${Date.now()}`,
            timestamp: createdAt,
            request: userRequest || "Prediccion sin prompt",
            horizon,
            method,
            summary,
          },
        ...prev,
      ].slice(0, 50),
    );

    await new Promise((resolve) => setTimeout(resolve, 400));
    const forecast = mockPredict(data, horizon);
    setPrediction(forecast);

    if (forecast.length === 0) {
      setConfidence(null);
      setExplanation("No se pudo generar una prediccion con los datos proporcionados.");
      setPredictionSnapshot(null);
      setLoading(false);
      return;
    }

    setPredictionSnapshot({
      generatedAt: createdAt,
      method,
      horizon,
      userRequest,
      predictions: forecast.map((point) => ({ ...point })),
      baseSeries: data.map((item) => ({ ...item })),
      summary,
    });

    const lastKnown = data[data.length - 1]?.value ?? forecast[0].value;
    const ratio = Math.abs(forecast[0].value - lastKnown) / Math.max(1, Math.abs(lastKnown));
    const confScore = Math.max(0.2, 1 - ratio);
    setConfidence(Math.round(confScore * 100));

    const annualisedTrend =
      data.length > 1 ? ((data[data.length - 1].value - data[0].value) / data.length).toFixed(4) : "0.0000";
    setExplanation(
      [
        `Metodo: ${method}.`,
        `Horizonte: ${horizon} pasos.`,
        `Puntos analizados: ${data.length}.`,
        `Tendencia media por periodo: ${annualisedTrend}.`,
        `Confianza heuristica: ${Math.round(confScore * 100)}%.`,
        userRequest ? `Solicitud: "${userRequest}".` : null,
      ]
        .filter(Boolean)
        .join(" "),
    );

    setLoading(false);
  }

  function handleUploadCSV(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setRawCSV(String(ev.target.result));
    };
    reader.readAsText(file);
  }

  const confidenceLabel = confidence === null ? "-" : `${confidence}%`;

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Dashboard de Pronosticos de Stocks</h1>
          <p className="text-sm text-slate-600">
            {activeView === "forecast"
              ? "Carga series temporales, solicita analisis y genera predicciones con explicaciones."
              : "Contrasta las predicciones generadas con estadisticas futuras y mide el error."}
          </p>
          <div className="mt-4 flex gap-2">
            <Button
              variant={activeView === "forecast" ? "default" : "secondary"}
              onClick={() => setActiveView("forecast")}
            >
              Dashboard de pronostico
            </Button>
            <Button
              variant={activeView === "comparison" ? "default" : "secondary"}
              onClick={() => setActiveView("comparison")}
            >
              Comparar con estadistica futura
            </Button>
          </div>
        </div>
        {activeView === "forecast" && (
          <div className="flex items-center gap-2">
            <Button onClick={handleLoadSample}>Cargar ejemplo</Button>
            <label className="inline-flex items-center gap-2">
              <input type="file" accept=".csv" onChange={handleUploadCSV} className="hidden" />
              <Button variant="secondary">Subir CSV</Button>
            </label>
          </div>
        )}
      </header>

      {activeView === "forecast" ? (
        <main className="grid grid-cols-12 gap-6">
          <section className="col-span-12 space-y-4 lg:col-span-4">
            <Card>
              <CardContent className="space-y-3 pt-6">
                <h2 className="text-lg font-medium text-slate-900">Entrada - Base de conocimiento</h2>
                <p className="text-sm text-slate-500">
                  Pega un CSV con columnas date y valor. Si el nombre difiere, selecciona la columna correcta.
                </p>

                <div className="space-y-2">
                  <Input
                    value={seriesKey}
                    onChange={(event) => setSeriesKey(event.target.value.toLowerCase())}
                    placeholder="Nombre de la columna de valor (price, close, etc.)"
                  />

                  <textarea
                    rows={10}
                    value={rawCSV}
                    onChange={(event) => setRawCSV(event.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    placeholder={`date,price\n2024-05-01,123.45`}
                  />

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select value={method} onValueChange={setMethod}>
                      <SelectTrigger className="sm:w-40">
                        <SelectValue placeholder="Metodo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ARIMA">ARIMA (demo)</SelectItem>
                        <SelectItem value="Prophet">Prophet (demo)</SelectItem>
                        <SelectItem value="RNN">RNN (demo)</SelectItem>
                      </SelectContent>
                    </Select>

                    <Input
                      type="number"
                      min={1}
                      value={horizon}
                      onChange={(event) => setHorizon(Number.parseInt(event.target.value, 10) || 1)}
                      className="sm:w-28"
                    />
                  </div>

                  <div>
                    <h3 className="text-sm font-medium text-slate-700">Solicitud del usuario</h3>
                    <Input
                      value={userRequest}
                      onChange={(event) => setUserRequest(event.target.value)}
                      placeholder="Ej: proyectar precio de cierre a 7 dias con explicacion"
                    />
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button onClick={handlePredict} disabled={loading || data.length === 0}>
                      {loading ? "Generando..." : "Generar prediccion"}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setPrediction([]);
                        setExplanation("");
                        setConfidence(null);
                        setPredictionSnapshot(null);
                      }}
                    >
                      Limpiar salida
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <h2 className="text-lg font-medium text-slate-900">Historial de solicitudes</h2>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-1 text-sm">
                  {history.length === 0 ? (
                    <div className="text-slate-500">Sin solicitudes previas.</div>
                  ) : (
                    history.map((entry) => (
                      <div key={entry.id} className="rounded border border-slate-200 p-2">
                        <div className="text-xs text-slate-500">{new Date(entry.timestamp).toLocaleString()}</div>
                        <div className="font-medium text-slate-800">{entry.request}</div>
                        <div className="text-xs text-slate-500">
                          {entry.method} · H={entry.horizon} · Puntos={entry.summary.points}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="col-span-12 space-y-4 lg:col-span-8">
            <Card>
              <CardContent className="pt-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-lg font-medium text-slate-900">Visualizacion</h2>
                    <p className="text-sm text-slate-500">Serie historica y proyeccion con intervalo de confianza.</p>
                  </div>
                  <div className="text-sm text-slate-600">Confianza: {confidenceLabel}</div>
                </div>

                <div className="mt-4 h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={[...data, ...prediction].map((item, idx) => ({ ...item, idx }))}>
                      <defs>
                        <linearGradient id="valueArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0f172a" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#0f172a" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" minTickGap={20} />
                      <YAxis />
                      <Tooltip />
                      <Area type="monotone" dataKey="value" stroke="#0f172a" fill="url(#valueArea)" />
                      {prediction.length > 0 && (
                        <>
                          <Line
                            type="monotone"
                            dataKey="value"
                            data={prediction}
                            stroke="#22c55e"
                            strokeWidth={2}
                            dot={false}
                          />
                          <Area
                            type="monotone"
                            dataKey="confHigh"
                            data={prediction.map((item) => ({
                              ...item,
                              value: item.confHigh,
                            }))}
                            stroke="none"
                            fill="#bbf7d0"
                            fillOpacity={0.25}
                          />
                          <Area
                            type="monotone"
                            dataKey="confLow"
                            data={prediction.map((item) => ({
                              ...item,
                              value: item.confLow,
                            }))}
                            stroke="none"
                            fill="#fecaca"
                            fillOpacity={0.2}
                          />
                        </>
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 rounded-md bg-white p-4 shadow-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-base font-medium text-slate-900">Salida - Prediccion</h3>
                      <p className="text-sm text-slate-500">
                        Consulta los puntos proyectados y los intervalos de confianza estimados.
                      </p>
                    </div>
                    <Button
                      onClick={() => {
                        const payload = JSON.stringify({ data, prediction, explanation, confidence }, null, 2);
                        navigator.clipboard?.writeText(payload);
                      }}
                    >
                      Copiar JSON
                    </Button>
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="max-h-56 overflow-y-auto rounded border border-slate-200">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-100 text-xs uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Horizonte</th>
                            <th className="px-3 py-2">Valor</th>
                            <th className="px-3 py-2">Intervalo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {prediction.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="px-3 py-3 text-center text-slate-500">
                                Sin datos de prediccion.
                              </td>
                            </tr>
                          ) : (
                            prediction.map((point) => (
                              <tr key={point.date} className="border-t border-slate-200">
                                <td className="px-3 py-2">{point.date}</td>
                                <td className="px-3 py-2">{point.value}</td>
                                <td className="px-3 py-2">
                                  {point.confLow} - {point.confHigh}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <h4 className="text-base font-medium text-slate-900">Explicacion</h4>
                        <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
                          {explanation || "Genera una prediccion para ver detalles de la explicacion."}
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 p-3 text-xs text-slate-500">
                        <div>Metodo: {method}</div>
                        <div>Horizonte: {horizon}</div>
                        <div>Puntos analizados: {data.length}</div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center">
                <h2 className="text-lg font-medium text-slate-900">Exportar</h2>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const csv =
                        rawCSV ||
                        (data.length > 0
                          ? ["date,value", ...data.map((item) => `${item.date},${item.value}`)].join("\n")
                          : "");
                      if (!csv) return;
                      const blob = new Blob([csv], { type: "text/csv" });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = "serie.csv";
                      link.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    Exportar CSV
                  </Button>

                  <Button
                    variant="secondary"
                    onClick={() => {
                      const payload = JSON.stringify({ data, prediction, explanation, confidence }, null, 2);
                      const blob = new Blob([payload], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = "prediccion.json";
                      link.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    Exportar JSON
                  </Button>

                  <span className="text-sm text-slate-500">
                    Lista para conectarse a tu agente via REST, Webhooks o embeddings.
                  </span>
                </div>
              </CardContent>
            </Card>
          </section>
        </main>
      ) : (
        <ComparisonDashboard
          snapshot={predictionSnapshot}
          onRequestForecast={() => setActiveView("forecast")}
        />
      )}

      <footer className="mt-6 text-xs text-slate-500">
        Conecta los dashboards con tu servicio de modelos y agrega tecnicas de explicabilidad en el backend.
      </footer>
    </div>
  );
}
