import { createFileRoute } from "@tanstack/react-router";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";

export const Route = createFileRoute("/api/run-valencia-pipeline")({
  server: {
    handlers: {
      GET: async () => {
        return new Promise((resolve) => {
          const cwd = process.cwd();
          const pythonProcess = spawn("python", ["python_pipelines/valencia_early_warning_pipeline.py"], {
            cwd,
            env: process.env,
          });

          const logs: string[] = [];

          pythonProcess.stdout.on("data", (data) => {
            const text = data.toString();
            logs.push(text);
            process.stdout.write(text);
          });

          pythonProcess.stderr.on("data", (data) => {
            const text = data.toString();
            logs.push(text);
            process.stderr.write(text);
          });

          pythonProcess.on("close", (code) => {
            const finalLog = `[BACKEND] Pipeline finished with code ${code}\n`;
            logs.push(finalLog);
            process.stdout.write(finalLog);

            let geojson = null;
            try {
              const geojsonPath = path.resolve(process.cwd(), "public/valencia-flood-prediction.geojson");
              if (fs.existsSync(geojsonPath)) {
                geojson = JSON.parse(fs.readFileSync(geojsonPath, "utf-8"));
              }
            } catch (err) {
              console.error("[BACKEND] Failed to read geojson:", err);
            }

            resolve(
              new Response(
                JSON.stringify({ ok: true, code, logs: logs.join(""), geojson }),
                {
                  headers: { "Content-Type": "application/json" },
                }
              )
            );
          });
        });
      },
    },
  },
});
