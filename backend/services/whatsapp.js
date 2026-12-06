function obterConfiguracao() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const telefoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const versao = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  const idioma = process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "pt_BR";

  return {
    token,
    telefoneId,
    versao,
    idioma,
    versaoValida: /^v\d+\.\d+$/.test(versao),
    templateTarefa: process.env.WHATSAPP_TEMPLATE_TAREFA?.trim(),
    templateRecado: process.env.WHATSAPP_TEMPLATE_RECADO?.trim(),
  };
}

function obterStatusWhatsApp() {
  const config = obterConfiguracao();
  const faltando = [];

  if (!config.token) faltando.push("WHATSAPP_ACCESS_TOKEN");
  if (!config.telefoneId) faltando.push("WHATSAPP_PHONE_NUMBER_ID");
  if (!config.versaoValida) faltando.push("WHATSAPP_API_VERSION");

  return {
    apiConfigurada: faltando.length === 0,
    templateTarefaConfigurado: Boolean(config.templateTarefa),
    templateRecadoConfigurado: Boolean(config.templateRecado),
    faltando,
  };
}

async function enviarModeloWhatsApp({ telefone, nomeModelo, parametros }) {
  const config = obterConfiguracao();
  const ausentes = [];
  if (!config.token) ausentes.push("WHATSAPP_ACCESS_TOKEN");
  if (!config.telefoneId) ausentes.push("WHATSAPP_PHONE_NUMBER_ID");
  if (!config.versaoValida) ausentes.push("WHATSAPP_API_VERSION");
  if (!nomeModelo) ausentes.push("modelo aprovado do WhatsApp");

  if (ausentes.length > 0) {
    throw new Error(`Integração WhatsApp incompleta: ${ausentes.join(", ")}.`);
  }

  const destinatario = String(telefone || "").replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(destinatario)) {
    throw new Error("O número precisa incluir o código do país, por exemplo +55.");
  }

  const resposta = await fetch(
    `https://graph.facebook.com/${config.versao}/${config.telefoneId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: destinatario,
        type: "template",
        template: {
          name: nomeModelo,
          language: { code: config.idioma },
          components: [
            {
              type: "body",
              parameters: parametros.map((texto) => ({
                type: "text",
                text: String(texto),
              })),
            },
          ],
        },
      }),
    }
  );

  let resultado;
  try {
    resultado = await resposta.json();
  } catch {
    throw new Error("A API do WhatsApp retornou uma resposta inválida.");
  }

  if (!resposta.ok) {
    throw new Error(
      resultado.error?.message || `A API do WhatsApp respondeu com HTTP ${resposta.status}.`
    );
  }

  const idMensagem = resultado.messages?.[0]?.id;
  if (!idMensagem) {
    throw new Error("A API do WhatsApp não confirmou o recebimento da mensagem.");
  }

  return idMensagem;
}

module.exports = { enviarModeloWhatsApp, obterStatusWhatsApp };
