const express = require("express");
const router = express.Router();
const pool = require("../db");
const autenticarAdmin = require("../middleware/autenticarAdmin");
const { enviarModeloWhatsApp, obterStatusWhatsApp } = require("../services/whatsapp");

router.use(autenticarAdmin);

router.get("/status", (req, res) => {
  const status = obterStatusWhatsApp();
  return res.status(200).json(status);
});

router.get("/destinatarios", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, nome, telefone_whatsapp
       FROM funcionarios
       WHERE whatsapp_opt_in = TRUE
         AND telefone_whatsapp IS NOT NULL
         AND BTRIM(telefone_whatsapp) <> ''
       ORDER BY nome`
    );

    return res.status(200).json(result.rows);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post("/mensagens", async (req, res) => {
  const mensagem = typeof req.body.mensagem === "string"
    ? req.body.mensagem.trim()
    : "";
  const funcionarioId = req.body.funcionario_id === null ||
    req.body.funcionario_id === undefined
    ? null
    : Number(req.body.funcionario_id);

  if (!mensagem) {
    return res.status(400).json({ error: "Escreva o recado que deseja enviar." });
  }

  if (mensagem.length > 900) {
    return res.status(400).json({ error: "O recado deve ter no máximo 900 caracteres." });
  }

  if (funcionarioId !== null && (!Number.isInteger(funcionarioId) || funcionarioId < 1)) {
    return res.status(400).json({ error: "Funcionário destinatário inválido." });
  }

  const status = obterStatusWhatsApp();
  if (!status.apiConfigurada || !status.templateRecadoConfigurado) {
    const faltando = [
      ...status.faltando,
      ...(!status.templateRecadoConfigurado ? ["WHATSAPP_TEMPLATE_RECADO"] : []),
    ];
    return res.status(503).json({
      error: "A integração WhatsApp ainda não está configurada por completo.",
      faltando,
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, nome, telefone_whatsapp
       FROM funcionarios
       WHERE whatsapp_opt_in = TRUE
         AND telefone_whatsapp IS NOT NULL
         AND BTRIM(telefone_whatsapp) <> ''
         AND ($1::bigint IS NULL OR id = $1)
       ORDER BY nome`,
      [funcionarioId],
    );

    if (result.rowCount === 0) {
      return res.status(409).json({
        error: funcionarioId === null
          ? "Não há funcionários com telefone e autorização para receber recados."
          : "Esse funcionário não tem telefone WhatsApp autorizado.",
      });
    }

    const resultados = [];
    for (const destinatario of result.rows) {
      try {
        const idMensagem = await enviarModeloWhatsApp({
          telefone: destinatario.telefone_whatsapp,
          nomeModelo: process.env.WHATSAPP_TEMPLATE_RECADO,
          parametros: [destinatario.nome, mensagem],
        });
        resultados.push({
          funcionario_id: destinatario.id,
          nome: destinatario.nome,
          status: "aceito",
          id_mensagem: idMensagem,
        });
      } catch (error) {
        resultados.push({
          funcionario_id: destinatario.id,
          nome: destinatario.nome,
          status: "falhou",
          erro: error.message,
        });
      }
    }

    const aceitas = resultados.filter((item) => item.status === "aceito").length;
    const falhas = resultados.length - aceitas;
    return res.status(200).json({ resultados, aceitas, falhas });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

module.exports = router;
