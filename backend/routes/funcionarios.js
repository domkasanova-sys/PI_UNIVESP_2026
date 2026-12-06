const express = require("express");
const router = express.Router();
const pool = require("../db");
const bcrypt = require("bcrypt");
const autenticarProprioPerfil = require("../middleware/autenticarProprioPerfil");
const autenticarAdmin = require("../middleware/autenticarAdmin");

function idValido(valor) {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function validarTelefoneWhatsapp(valor) {
  if (valor === undefined) {
    return { presente: false, valor: null };
  }

  if (valor === null) {
    return { presente: true, valor: null };
  }

  if (typeof valor !== "string") {
    return { presente: true, erro: "O telefone WhatsApp deve ser um texto." };
  }

  const telefone = valor.trim();
  if (telefone.length > 32) {
    return { presente: true, erro: "O telefone WhatsApp deve ter até 32 caracteres." };
  }

  return { presente: true, valor: telefone || null };
}

function validarWhatsappOptIn(valor) {
  if (valor === undefined) {
    return { presente: false, valor: false };
  }

  if (typeof valor !== "boolean") {
    return { presente: true, erro: "A autorização para WhatsApp deve ser verdadeira ou falsa." };
  }

  return { presente: true, valor };
}

router.get("/:id/foto", async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identificador do funcionário inválido." });
  }

  try {
    const result = await pool.query(
      "SELECT foto_perfil FROM funcionarios WHERE id = $1",
      [id]
    );

    if (result.rowCount === 0 || !result.rows[0].foto_perfil) {
      return res.status(404).end();
    }

    res.set("Content-Type", "image/jpeg");
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    return res.status(200).send(result.rows[0].foto_perfil);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.put("/:id/foto", autenticarProprioPerfil, express.raw({ type: "image/jpeg", limit: "1mb" }), async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identificador do funcionário inválido." });
  }

  if (
    !Buffer.isBuffer(req.body) ||
    req.body.length < 3 ||
    req.body[0] !== 0xff ||
    req.body[1] !== 0xd8 ||
    req.body[2] !== 0xff
  ) {
    return res.status(400).json({ error: "Envie uma imagem JPEG válida." });
  }

  try {
    const result = await pool.query(
      `UPDATE funcionarios
       SET foto_perfil = $1,
           foto_perfil_atualizada_em = NOW()
       WHERE id = $2
       RETURNING id, foto_perfil_atualizada_em`,
      [req.body, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Funcionário não encontrado." });
    }

    return res.status(200).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.delete("/:id/foto", autenticarProprioPerfil, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identificador do funcionário inválido." });
  }

  try {
    const result = await pool.query(
      `UPDATE funcionarios
       SET foto_perfil = NULL,
           foto_perfil_atualizada_em = NULL
       WHERE id = $1
       RETURNING id`,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Funcionário não encontrado." });
    }

    return res.status(200).json({ message: "Foto de perfil removida." });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.get("/", async (req, res) => {
  const { nome } = req.query;

  try {
    let result;

    if (nome) {
      result = await pool.query(
        `SELECT id, nome, cargo, username, is_admin, foto_perfil_atualizada_em
         FROM funcionarios WHERE nome ILIKE $1`,
        [`%${nome}%`],
      );
    } else {
      result = await pool.query(
        "SELECT id, nome, cargo, username, is_admin, foto_perfil_atualizada_em FROM funcionarios"
      );
    }

    res.status(200).json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get("/admin", autenticarAdmin, async (req, res) => {
  const { nome } = req.query;

  try {
    const result = await pool.query(
      `SELECT id, nome, cargo, username, telefone_whatsapp, is_admin,
              whatsapp_opt_in, foto_perfil_atualizada_em
       FROM funcionarios
       WHERE ($1::text IS NULL OR nome ILIKE $2)
       ORDER BY nome`,
      [nome || null, nome ? `%${nome}%` : null],
    );

    return res.status(200).json(result.rows);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post("/criar", autenticarAdmin, async (req, res) => {
  const { nome, cargo, username, senha, is_admin, telefone_whatsapp, whatsapp_opt_in } = req.body;
  const nomeLimpo = typeof nome === "string" ? nome.trim() : "";
  const cargoLimpo = typeof cargo === "string" ? cargo.trim() : "";
  const usuarioLimpo = typeof username === "string" ? username.trim() : "";
  const telefone = validarTelefoneWhatsapp(telefone_whatsapp);
  const autorizacaoWhatsapp = validarWhatsappOptIn(whatsapp_opt_in);

  if (!nomeLimpo || !cargoLimpo) {
    return res.status(400).json({ error: "Nome e cargo são obrigatórios." });
  }

  if (telefone.erro) {
    return res.status(400).json({ error: telefone.erro });
  }

  if (autorizacaoWhatsapp.erro) {
    return res.status(400).json({ error: autorizacaoWhatsapp.erro });
  }

  if (autorizacaoWhatsapp.valor && !telefone.valor) {
    return res.status(400).json({ error: "Informe o telefone antes de registrar a autorização para WhatsApp." });
  }

  if (usuarioLimpo && !senha) {
    return res.status(400).json({ error: "Informe uma senha para o usuário." });
  }

  if (!usuarioLimpo && senha) {
    return res.status(400).json({ error: "Informe o usuário para definir uma senha." });
  }

  if (senha && typeof senha === "string" && senha.length < 6) {
    return res.status(400).json({ error: "A senha deve ter pelo menos 6 caracteres." });
  }

  try {
    const senhaHash = usuarioLimpo && senha
      ? await bcrypt.hash(senha, 10)
      : null;

    const result = await pool.query(
      `INSERT INTO funcionarios (
         nome, cargo, username, senha, is_admin, telefone_whatsapp,
         whatsapp_opt_in, whatsapp_opt_in_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END)
       RETURNING id, nome, cargo, username, is_admin, telefone_whatsapp, whatsapp_opt_in`,
      [
        nomeLimpo,
        cargoLimpo,
        usuarioLimpo || null,
        senhaHash,
        is_admin === true,
        telefone.valor,
        autorizacaoWhatsapp.valor,
      ],
    );

    res.status(201).json(result.rows[0]);

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "Este usuário já está cadastrado." });
    }
    res.status(500).json({ error: error.message });
  }
});

router.post("/criar/interno", autenticarAdmin, async (req, res) => {
  const { nome, cargo, username, senha, is_admin, telefone_whatsapp, whatsapp_opt_in } = req.body;
  const nomeLimpo = typeof nome === "string" ? nome.trim() : "";
  const cargoLimpo = typeof cargo === "string" ? cargo.trim() : "";
  const usuarioLimpo = typeof username === "string" ? username.trim() : "";
  const telefone = validarTelefoneWhatsapp(telefone_whatsapp);
  const autorizacaoWhatsapp = validarWhatsappOptIn(whatsapp_opt_in);

  try {
    if (!nomeLimpo || !cargoLimpo) {
      return res.status(400).json({ error: "Nome e cargo são obrigatórios." });
    }

    if (telefone.erro) {
      return res.status(400).json({ error: telefone.erro });
    }

    if (autorizacaoWhatsapp.erro) {
      return res.status(400).json({ error: autorizacaoWhatsapp.erro });
    }

    if (autorizacaoWhatsapp.valor && !telefone.valor) {
      return res.status(400).json({ error: "Informe o telefone antes de registrar a autorização para WhatsApp." });
    }

    if (usuarioLimpo && !senha) {
      return res.status(400).json({ error: "Informe uma senha para o usuário." });
    }

    const senhaHash = usuarioLimpo && senha ? await bcrypt.hash(senha, 10) : null;
    const result = await pool.query(
      `INSERT INTO funcionarios (
         nome, cargo, username, senha, is_admin, telefone_whatsapp,
         whatsapp_opt_in, whatsapp_opt_in_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END)
       RETURNING id, nome, cargo, username, is_admin, telefone_whatsapp, whatsapp_opt_in`,
      [
        nomeLimpo,
        cargoLimpo,
        usuarioLimpo || null,
        senhaHash,
        is_admin === true,
        telefone.valor,
        autorizacaoWhatsapp.valor,
      ],
    );

    res.status(201).json(result.rows[0]);

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "Este usuário já está cadastrado." });
    }
    res.status(500).json({ error: error.message });
  }
});


router.put("/:id/perfil", autenticarProprioPerfil, async (req, res) => {
  const id = idValido(req.params.id);
  const { nome, cargo, username, senha } = req.body;

  try {
    const senhaHash = senha ? await bcrypt.hash(senha, 10) : null;
    const result = await pool.query(
      `UPDATE funcionarios
       SET nome = COALESCE($1, nome),
           cargo = COALESCE($2, cargo),
           username = COALESCE($3, username),
           senha = COALESCE($4, senha)
       WHERE id = $5
       RETURNING id, nome, cargo, username, is_admin, foto_perfil_atualizada_em`,
      [nome, cargo, username, senhaHash, id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Funcionário não encontrado." });
    }

    return res.status(200).json(result.rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "Este usuário já está cadastrado." });
    }
    return res.status(500).json({ error: error.message });
  }
});

router.put("/:id", autenticarAdmin, async (req, res) => {
  const id = idValido(req.params.id);
  const { nome, cargo, username, senha, is_admin, telefone_whatsapp, whatsapp_opt_in } = req.body;
  const usuarioLimpo = typeof username === "string" ? username.trim() : null;
  const telefone = validarTelefoneWhatsapp(telefone_whatsapp);
  const autorizacaoWhatsapp = validarWhatsappOptIn(whatsapp_opt_in);

  if (!id) {
    return res.status(400).json({ error: "Identificador do funcionário inválido." });
  }

  try {
    if (telefone.erro) {
      return res.status(400).json({ error: telefone.erro });
    }

    if (autorizacaoWhatsapp.erro) {
      return res.status(400).json({ error: autorizacaoWhatsapp.erro });
    }

    if (senha && !usuarioLimpo) {
      return res.status(400).json({ error: "Informe o usuário para definir uma senha." });
    }

    if (senha && typeof senha === "string" && senha.length < 6) {
      return res.status(400).json({ error: "A senha deve ter pelo menos 6 caracteres." });
    }

    const atual = await pool.query(
      `SELECT username, telefone_whatsapp, whatsapp_opt_in
       FROM funcionarios
       WHERE id = $1`,
      [id],
    );

    if (atual.rowCount === 0) {
      return res.status(404).json({ error: "Funcionário não encontrado." });
    }

    if (usuarioLimpo && !senha && atual.rows[0].username !== usuarioLimpo) {
      return res.status(400).json({ error: "Informe uma senha ao cadastrar o novo usuário." });
    }

    const telefoneFinal = telefone.presente
      ? telefone.valor
      : atual.rows[0].telefone_whatsapp;
    const atualizarOptIn = autorizacaoWhatsapp.presente || (telefone.presente && !telefone.valor);
    const optInFinal = telefone.presente && !telefone.valor
      ? false
      : autorizacaoWhatsapp.presente
        ? autorizacaoWhatsapp.valor
        : atual.rows[0].whatsapp_opt_in;

    if (optInFinal && !telefoneFinal) {
      return res.status(400).json({ error: "Informe o telefone antes de autorizar mensagens pelo WhatsApp." });
    }

    const senhaHash = senha ? await bcrypt.hash(senha, 10) : null;

    const result = await pool.query(
      `UPDATE funcionarios 
                SET nome = COALESCE($1, nome),
                    cargo = COALESCE($2, cargo),
                    username = COALESCE($3, username),
                    is_admin = COALESCE($4, is_admin),
                    senha = COALESCE($5, senha),
                    telefone_whatsapp = CASE WHEN $6 THEN $7 ELSE telefone_whatsapp END,
                    whatsapp_opt_in = CASE WHEN $8 THEN $9 ELSE whatsapp_opt_in END,
                    whatsapp_opt_in_at = CASE
                      WHEN $8 AND $9 THEN COALESCE(whatsapp_opt_in_at, NOW())
                      WHEN $8 THEN NULL
                      ELSE whatsapp_opt_in_at
                    END
            WHERE id = $10
          RETURNING id, nome, cargo, username, telefone_whatsapp, whatsapp_opt_in,
                    is_admin, foto_perfil_atualizada_em`,
      [
        nome,
        cargo,
        usuarioLimpo,
        is_admin,
        senhaHash,
        telefone.presente,
        telefone.valor,
        atualizarOptIn,
        optInFinal,
        id,
      ],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Funcionário não encontrado" });
    }

    res.status(200).json(result.rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "Este usuário já está cadastrado." });
    }
    res.status(500).json({ error: error.message });
  }
});

router.put("/:id/admin", autenticarAdmin, async (req, res) => {
  const { id } = req.params;
  const { is_admin } = req.body;

  try {
    const result = await pool.query(
      `UPDATE funcionarios 
                SET 
                    is_admin = COALESCE($1, is_admin)
            WHERE id = $2
          RETURNING *`,
      [is_admin, id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Funcionário não encontrado" });
    }

    res.status(200).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get("/:id/exclusao-resumo", autenticarAdmin, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identificador do funcionário inválido." });
  }

  try {
    const result = await pool.query(
      `SELECT
         funcionario.nome,
         (SELECT COUNT(*)::int FROM tarefas
          WHERE funcionario_id = funcionario.id AND finalizado IS NOT TRUE) AS tarefas_abertas,
         (SELECT COUNT(*)::int FROM tarefas
          WHERE funcionario_id = funcionario.id AND finalizado IS TRUE) AS tarefas_concluidas,
         (SELECT COUNT(*)::int FROM escalas
          WHERE funcionario_id = funcionario.id) AS escalas,
         (SELECT COUNT(*)::int FROM checklist_dias
          WHERE responsavel_id = funcionario.id AND concluido = TRUE) AS itens_checklist_concluidos
       FROM funcionarios AS funcionario
       WHERE funcionario.id = $1`,
      [id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Funcionário não encontrado." });
    }

    return res.status(200).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.delete("/:id", autenticarAdmin, async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identificador do funcionário inválido." });
  }

  if (Number(req.usuarioId) === id) {
    return res.status(409).json({ error: "Não é possível excluir o administrador da sessão atual." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const funcionario = await client.query(
      "SELECT id FROM funcionarios WHERE id = $1 FOR UPDATE",
      [id],
    );

    if (funcionario.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Funcionário não encontrado" });
    }

    await client.query("DELETE FROM tarefas WHERE funcionario_id = $1", [id]);
    await client.query("DELETE FROM escalas WHERE funcionario_id = $1", [id]);
    await client.query("DELETE FROM checklist_dias WHERE responsavel_id = $1", [id]);
    await client.query("DELETE FROM funcionarios WHERE id = $1", [id]);
    await client.query("COMMIT");

    res.status(200).json({ message: "Funcionário excluído com sucesso" });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23503") {
      return res.status(409).json({
        error: "Não foi possível excluir o funcionário por causa de outros registros vinculados.",
      });
    }
    return res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

module.exports = router;
