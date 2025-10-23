import React, { useEffect, useMemo, useState } from "react";
import {
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Card, CardContent } from "@/components/ui/card.jsx";
import { Button } from "@/components/ui/button.jsx";
import { Input } from "@/components/ui/input.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.jsx";
import { asNumber, parseCSV } from "@/lib/series.js";

function computeComparison(predictions, actualSeries) {
  if (!predictions || predictions.length === 0) {
    return { rows: [], metrics: null };
  }

  const actualMap = new Map(actualSeries.map((point) => [point.date, point.value]));
  const rows = predictions.map((prediction, index) => {
    const fallbackActual = actualSeries[index]?.value ?? null;
    const actual = actualMap.has(prediction.date) ? actualMap.get(prediction.date) : fallbackActual;
    const error = actual !== null ? actual - prediction.value : null;
    const absError = error !== null ? Math.abs(error) : null;
    const pctError =
      actual !== null && Math.abs(actual) > 1e-8 ? (error / actual) * 100 : null;

    return {
      horizon: prediction.date,
      predicted: prediction.value,
      actual,
      error: error !== null ? Number.parseFloat(error.toFixed(4)) : null,
      absError: absError !== null ? Number.parseFloat(absError.toFixed(4)) : null,
      pctError: pctError !== null ? Number.parseFloat(pctError.toFixed(2)) : null,
    };
  });

  const validRows = rows.filter((row) => row.actual !== null);
  if (validRows.length === 0) {
    return { rows, metrics: null };
  }

  const mae = validRows.reduce((acc, row) => acc + row.absError, 0) / validRows.length;
  const mse = validRows.reduce((acc, row) => acc + row.error * row.error, 0) / validRows.length;
  const nonZeroActuals = validRows.filter((row) => Math.abs(row.actual) > 1e-8);
  const mape =
    nonZeroActuals.length > 0
      ? (nonZeroActuals.reduce((acc, row) => acc + Math.abs(row.error / row.actual), 0) / nonZeroActuals.length) * 100
      : null;
  const bias = validRows.reduce((acc, row) => acc + row.error, 0) / validRows.length;
  const coverage = (validRows.length / predictions.length) * 100;

  return {
    rows,
    metrics: {
      mae: Number.parseFloat(mae.toFixed(4)),
      rmse: Number.parseFloat(Math.sqrt(mse).toFixed(4)),
      bias: Number.parseFloat(bias.toFixed(4)),
      mape: mape !== null ? Number.parseFloat(mape.toFixed(2)) : null,
      coverage: Number.parseFloat(coverage.toFixed(1)),
      compared: validRows.length,
      total: predictions.length,
    },
  };
}

export default function ComparisonDashboard({ snapshot, onRequestForecast }) {
  const [actualCSV, setActualCSV] = useState("");
  const [valueKey, setValueKey] = useState("value");
  const [actualSeries, setActualSeries] = useState([]);

  useEffect(() => {
    setActualCSV("");
    setActualSeries([]);
    setValueKey("value");
  }, [snapshot?.generatedAt]);

  const candidateColumns = useMemo(() => {
    const parsed = parseCSV(actualCSV);
    if (parsed.length === 0) return [];
    return Object.keys(parsed[0]);
  }, [actualCSV]);

  useEffect(() => {
    if (candidateColumns.length > 0 && !candidateColumns.includes(valueKey)) {
      const fallback = candidateColumns.find((column) => column !== "date") ?? candidateColumns[0];
      setValueKey(fallback);
    }
  }, [candidateColumns, valueKey]);

  useEffect(() => {
    const parsed = parseCSV(actualCSV);
    if (parsed.length === 0) {
      setActualSeries([]);
      return;
    }

    const normalisedKey = valueKey.toLowerCase();
    const fallbackKey = candidateColumns.find((column) => column !== "date") ?? normalisedKey;

    const series = parsed
      .map((row, index) => {
        const value = asNumber(row[normalisedKey] ?? row[fallbackKey]);
        const date =
          row.date ??
          row.timestamp ??
          row.time ??
          (snapshot?.predictions?.[index]?.date ?? `t+${index + 1}`);
        return { date, value };
      })
      .filter((point) => point.value !== null);

    setActualSeries(series);
  }, [actualCSV, valueKey, candidateColumns, snapshot]);

  const predictions = snapshot?.predictions ?? [];
  const generatedLabel = snapshot?.generatedAt ? new Date(snapshot.generatedAt).toLocaleString() : "N/A";
  const comparison = useMemo(
    () => computeComparison(predictions, actualSeries),
    [snapshot, actualSeries],
  );

  const chartData = useMemo(
    () =>
      comparison.rows.map((row, index) => ({
        ...row,
        idx: index,
      })),
    [comparison.rows],
  );

  function handleUploadActualCSV(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setActualCSV(String(ev.target.result));
    };
    reader.readAsText(file);
  }

  function handleLoadActualSample() {
    if (!snapshot || !snapshot.predictions || snapshot.predictions.length === 0) return;
    const synthetic = snapshot.predictions.map((prediction) => {
      const noise = (Math.random() - 0.5) * Math.max(1, Math.abs(prediction.value) * 0.08);
      const actual = Number.parseFloat((prediction.value + noise).toFixed(2));
      return { date: prediction.date, value: actual };
    });
    const csv = ["date,value", ...synthetic.map((point) => `${point.date},${point.value}`)].join("\n");
    setActualCSV(csv);
    setValueKey("value");
  }

  if (!snapshot || predictions.length === 0) {
    return (
      <div className="grid gap-6">
        <Card>
          <CardContent className="space-y-4 pt-6">
            <h2 className="text-lg font-medium text-slate-900">Genera una prediccion para comparar</h2>
            <p className="text-sm text-slate-600">
              Primero ejecuta el dashboard de pronostico y guarda la prediccion. Luego podras cargar las estadisticas
              reales para medir el error.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={onRequestForecast}>Ir al dashboard de pronostico</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-12 gap-6">
      <section className="col-span-12 space-y-4 lg:col-span-4">
        <Card>
          <CardContent className="space-y-3 pt-6">
            <h2 className="text-lg font-medium text-slate-900">Contexto de la prediccion</h2>
            <div className="rounded border border-slate-200 p-3 text-xs text-slate-600">
              <div>Generada: {generatedLabel}</div>
              <div>Metodo: {snapshot.method}</div>
              <div>Horizonte: {snapshot.horizon}</div>
              <div>Solicitud: {snapshot.userRequest || "-"}</div>
              <div>Puntos base: {snapshot.summary?.points ?? "-"}</div>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                const payload = JSON.stringify(snapshot, null, 2);
                navigator.clipboard?.writeText(payload);
              }}
            >
              Copiar prediccion
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 pt-6">
            <h2 className="text-lg font-medium text-slate-900">Carga estadistica futura</h2>
            <p className="text-sm text-slate-600">
              Pega un CSV con las observaciones reales o sube un archivo para contrastar los resultados. Selecciona la
              columna con el valor observado.
            </p>

            <div className="flex flex-wrap gap-2">
              <Button onClick={handleLoadActualSample} variant="secondary">
                Cargar ejemplo de estadistica
              </Button>
              <label className="inline-flex items-center gap-2">
                <input type="file" accept=".csv" onChange={handleUploadActualCSV} className="hidden" />
                <Button variant="secondary">Subir CSV</Button>
              </label>
            </div>

            <Select value={valueKey} onValueChange={setValueKey}>
              <SelectTrigger>
                <SelectValue placeholder="Columna de valor" />
              </SelectTrigger>
              <SelectContent>
                {candidateColumns.length === 0 ? (
                  <SelectItem value={valueKey} disabled>
                    {valueKey}
                  </SelectItem>
                ) : (
                  candidateColumns.map((column) => (
                    <SelectItem key={column} value={column}>
                      {column}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>

            <textarea
              rows={10}
              value={actualCSV}
              onChange={(event) => setActualCSV(event.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              placeholder={`date,value\n2024-06-01,127.8`}
            />

            <div className="rounded border border-slate-200 p-3 text-xs text-slate-500">
              <div>Filas cargadas: {actualSeries.length}</div>
              <div>Columnas detectadas: {candidateColumns.length || "—"}</div>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="col-span-12 space-y-4 lg:col-span-8">
        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-medium text-slate-900">Comparacion de series</h2>
                <p className="text-sm text-slate-500">
                  Visualiza la prediccion frente a la estadistica futura cargada.
                </p>
              </div>
              <div className="text-sm text-slate-600">
                Puntos comparados: {comparison.metrics?.compared ?? 0} / {comparison.metrics?.total ?? predictions.length}
              </div>
            </div>

            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="horizon" minTickGap={16} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="predicted" stroke="#2563eb" strokeWidth={2} dot={false} name="Prediccion" />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    stroke="#16a34a"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    name="Estadistica futura"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-lg font-medium text-slate-900">Metricas de error</h2>
              <Button
                variant="secondary"
                onClick={() => {
                  const payload = JSON.stringify({ comparison: comparison.rows, metrics: comparison.metrics }, null, 2);
                  navigator.clipboard?.writeText(payload);
                }}
              >
                Copiar comparacion
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard label="MAE" value={comparison.metrics?.mae} suffix="" />
              <MetricCard label="RMSE" value={comparison.metrics?.rmse} suffix="" />
              <MetricCard label="Bias" value={comparison.metrics?.bias} suffix="" />
              <MetricCard label="MAPE" value={comparison.metrics?.mape} suffix="%" />
              <MetricCard label="Cobertura" value={comparison.metrics?.coverage} suffix="%" />
            </div>

            <div className="max-h-64 overflow-y-auto rounded border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Horizonte</th>
                    <th className="px-3 py-2">Prediccion</th>
                    <th className="px-3 py-2">Estadistica futura</th>
                    <th className="px-3 py-2">Error</th>
                    <th className="px-3 py-2">Error %</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-3 text-center text-slate-500">
                        Carga datos para iniciar la comparacion.
                      </td>
                    </tr>
                  ) : (
                    comparison.rows.map((row) => (
                      <tr key={row.horizon} className="border-t border-slate-200">
                        <td className="px-3 py-2">{row.horizon}</td>
                        <td className="px-3 py-2">{row.predicted ?? "—"}</td>
                        <td className="px-3 py-2">{row.actual ?? "—"}</td>
                        <td className="px-3 py-2">{row.error ?? "—"}</td>
                        <td className="px-3 py-2">{row.pctError !== null ? `${row.pctError}%` : "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function MetricCard({ label, value, suffix }) {
  return (
    <div className="rounded border border-slate-200 p-3">
      <div className="text-xs uppercase text-slate-500">{label}</div>
      <div className="text-lg font-semibold text-slate-900">
        {value === null || value === undefined || Number.isNaN(value) ? "—" : `${value}${suffix}`}
      </div>
    </div>
  );
}
