function obterConfiguracao() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const remetente = process.env.TWILIO_WHATSAPP_FROM?.trim();
  const templateRecadoSid = process.env.TWILIO_WHATSAPP_TEMPLATE_RECADO_SID?.trim();
  const templateTarefaSid = process.env.TWILIO_WHATSAPP_TEMPLATE_TAREFA_SID?.trim();

  return {
    accountSid,
    authToken,
    remetente,
    templateRecadoSid,
    templateTarefaSid,
  };
}

function obterStatusWhatsApp() {
  const config = obterConfiguracao();
  const faltando = [];

  if (!config.accountSid) faltando.push("TWILIO_ACCOUNT_SID");
  if (!config.authToken) faltando.push("TWILIO_AUTH_TOKEN");
  if (!config.remetente) faltando.push("TWILIO_WHATSAPP_FROM");

  return {
    apiConfigurada: faltando.length === 0,
    templateTarefaConfigurado: Boolean(config.templateTarefaSid),
    templateRecadoConfigurado: Boolean(config.templateRecadoSid),
    templateRecadoFixo: Boolean(config.templateRecadoSid),
    faltandoTemplateTarefa: config.templateTarefaSid ? [] : ["TWILIO_WHATSAPP_TEMPLATE_TAREFA_SID"],
    faltandoTemplateRecado: config.templateRecadoSid ? [] : ["TWILIO_WHATSAPP_TEMPLATE_RECADO_SID"],
    provedor: "twilio",
    faltando,
  };
}

function normalizarTelefoneWhatsapp(telefone) {
  let numero = String(telefone || "").replace(/\D/g, "");
  if (numero.length === 10 || numero.length === 11) numero = `55${numero}`;
  return numero;
}

function normalizarRemetenteWhatsapp(remetente) {
  const numero = String(remetente || "")
    .replace(/^whatsapp:/i, "")
    .replace(/[^\d+]/g, "");
  return `whatsapp:${numero}`;
}

async function enviarMensagemWhatsApp({ telefone, mensagem, contentSid, variaveis }) {
  const config = obterConfiguracao();
  const ausentes = [];
  if (!config.accountSid) ausentes.push("TWILIO_ACCOUNT_SID");
  if (!config.authToken) ausentes.push("TWILIO_AUTH_TOKEN");
  if (!config.remetente) ausentes.push("TWILIO_WHATSAPP_FROM");

  if (ausentes.length > 0) {
    throw new Error(`Integração WhatsApp incompleta: ${ausentes.join(", ")}.`);
  }

  const destinatario = normalizarTelefoneWhatsapp(telefone);
  if (!/^\d{8,15}$/.test(destinatario)) {
    throw new Error("O número precisa incluir o código do país, por exemplo +55.");
  }

  const texto = String(mensagem || "").trim();
  if (!contentSid && !texto) {
    throw new Error("A mensagem do WhatsApp não pode estar vazia.");
  }

  const corpo = new URLSearchParams({
    From: normalizarRemetenteWhatsapp(config.remetente),
    To: `whatsapp:+${destinatario}`,
  });
  if (contentSid) {
    corpo.set("ContentSid", contentSid);
  } else {
    corpo.set("Body", texto);
  }
  if (contentSid && variaveis?.length) {
    corpo.set(
      "ContentVariables",
      JSON.stringify(Object.fromEntries(variaveis.map((valor, indice) => [
        String(indice + 1),
        String(valor),
      ]))),
    );
  }

  const resposta = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: corpo,
    }
  );

  let resultado;
  try {
    resultado = await resposta.json();
  } catch {
    throw new Error("A API do WhatsApp retornou uma resposta inválida.");
  }
  if (!resposta.ok) {
    if (resultado.code === 20003) {
      throw new Error(
        "A autenticação da Twilio falhou. Confirme TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN no Render e reinicie o serviço."
      );
    }
    if (resultado.code === 63016) {
      throw new Error(
        "A janela de atendimento do WhatsApp expirou. O destinatário precisa enviar uma mensagem ao Sandbox nas últimas 24 horas ou o envio precisa usar um modelo aprovado."
      );
    }
    throw new Error(
      resultado.message || `A API da Twilio respondeu com HTTP ${resposta.status}.`
    );
  }

  if (!resultado.sid) {
    throw new Error("A Twilio não confirmou o recebimento da mensagem.");
  }

  return resultado.sid;
}

module.exports = {
  enviarMensagemWhatsApp,
  obterStatusWhatsApp,
};
