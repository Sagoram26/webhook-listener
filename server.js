import express from "express";
import crypto from "crypto";
import { spawn } from "child_process";
import "dotenv/config";

const app = express();

// Route de test GET
app.get("/webhook/github", (req, res) => {
  res.send("Webhook listener actif ! Utilisez POST pour envoyer des webhooks GitHub.");
});

app.post(
  "/webhook/github",
  express.raw({ type: "*/*" }),
  async (req, res) => {
    try {
      const secret = process.env.GITHUB_WEBHOOK_SECRET;
      if (!secret) return res.status(500).send("GITHUB_WEBHOOK_SECRET manquant");

      const sigHeader = req.header("X-Hub-Signature-256");
      if (!sigHeader) return res.status(401).send("En-tête de signature manquant");

      const expected =
        "sha256=" + crypto.createHmac("sha256", secret).update(req.body).digest("hex");

      const ok = crypto.timingSafeEqual(
        Buffer.from(sigHeader),
        Buffer.from(expected)
      );
      if (!ok) return res.status(401).send("Signature invalide");

      const payload = JSON.parse(req.body.toString("utf8"));
      const event = req.header("X-GitHub-Event");
      if (event !== "push") return res.status(200).send("Événement ignoré");

      const targetBranch = process.env.TARGET_BRANCH || "main";
      const ref = payload?.ref;
      if (ref !== `refs/heads/${targetBranch}`) {
        return res.status(200).send(`Branche ignorée ${ref}`);
      }

      const script = process.platform === "win32" ? "deploy.ps1" : "deploy.sh";
      const cmd = process.platform === "win32" ? "powershell.exe" : "bash";
      const args =
        process.platform === "win32"
          ? ["-ExecutionPolicy", "Bypass", "-File", script]
          : [script];

      const child = spawn(cmd, args, { env: process.env, stdio: "inherit" });
      child.on("exit", (code) => {
        if (code === 0) console.log("Déploiement terminé avec succès");
        else console.error("Échec du déploiement, code", code);
      });

      res.status(200).send("Déploiement déclenché");
    } catch (error) {
      console.error(error);
      res.status(500).send("Erreur serveur");
    }
  }
);

const port = Number(process.env.WEBHOOK_PORT || 9000);
app.listen(port, () => {
  console.log(`Webhook listener sur http://localhost:${port}/webhook/github`);
});
