import { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import api from "../../services/api";
import "./index.css";

function WhatsApp() {
  const [status, setStatus] = useState(null);
  const [destinatarios, setDestinatarios] = useState([]);
  const [funcionarioId, setFuncionarioId] = useState("todos");
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    let ativo = true;

    Promise.all([
      api.get("/whatsapp/status"),
      api.get("/whatsapp/destinatarios"),
    ])
      .then(([respostaStatus, respostaDestinatarios]) => {
        if (!ativo) return;
        setStatus(respostaStatus.data);
        setDestinatarios(respostaDestinatarios.data);
      })
      .catch((error) => {
        if (ativo) {
          setErro(
            error.response?.data?.error ||
              "Não foi possível carregar a configuração do WhatsApp."
          );
        }
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, []);

  async function enviarRecado(event) {
    event.preventDefault();
    setErro("");
    setResultado(null);

    const paraTodos = funcionarioId === "todos";
    if (
      paraTodos &&
      !window.confirm(
        `Enviar este recado para os ${destinatarios.length} funcionários autorizados?`
      )
    ) {
      return;
    }

    try {
      setEnviando(true);
      const { data } = await api.post("/whatsapp/mensagens", {
        funcionario_id: paraTodos ? null : Number(funcionarioId),
        mensagem: mensagem.trim(),
      });
      setResultado(data);
      if (data.falhas === 0) setMensagem("");
    } catch (error) {
      setErro(
        error.response?.data?.error ||
          "Não foi possível enviar o recado pelo WhatsApp."
      );
    } finally {
      setEnviando(false);
    }
  }

  const apiConfigurada = status?.apiConfigurada === true;
  const templateFixoConfigurado = status?.templateRecadoFixo === true;
  const podeEnviar =
    !carregando &&
    !enviando &&
    apiConfigurada &&
    destinatarios.length > 0;
  const podeEnviarRecado = podeEnviar && (templateFixoConfigurado || Boolean(mensagem.trim()));

  return (
    <Layout title="Recados pelo WhatsApp" ativo="Recados WhatsApp">
      <section className="whatsappContainer">
        <h2 className="whatsappTitle">Enviar recado</h2>
        <p className="whatsappIntro">
          Os recados são enviados somente a funcionários com telefone cadastrado
          e autorização registrada.
        </p>

        {!apiConfigurada && (
          <div className="whatsappAviso" role="status">
            A API do WhatsApp ainda não está configurada no Render.
            {status?.faltando?.length > 0 && (
              <span> Variáveis pendentes: {status.faltando.join(", ")}.</span>
            )}
          </div>
        )}

        {templateFixoConfigurado && (
          <div className="whatsappAviso" role="status">
            Envio de teste: será enviado o modelo fixo da Twilio. O texto
            personalizado não será incluído.
          </div>
        )}

        {apiConfigurada && !templateFixoConfigurado && (
          <div className="whatsappAviso" role="status">
            No Sandbox, o texto livre só pode ser enviado nas 24 horas após o
            destinatário mandar uma mensagem para o WhatsApp.
          </div>
        )}

        {!carregando && destinatarios.length === 0 && (
          <div className="whatsappAviso" role="status">
            Nenhum funcionário tem telefone e autorização para receber mensagens.
          </div>
        )}

        {erro && <p className="whatsappErro" role="alert">{erro}</p>}

        <form className="whatsappForm" onSubmit={enviarRecado}>
          <label htmlFor="destinatarioWhatsapp">Destinatário</label>
          <select
            id="destinatarioWhatsapp"
            value={funcionarioId}
            onChange={(event) => setFuncionarioId(event.target.value)}
            disabled={carregando || enviando || destinatarios.length === 0}
          >
            <option value="todos">
              Todos os autorizados ({destinatarios.length})
            </option>
            {destinatarios.map((destinatario) => (
              <option key={destinatario.id} value={destinatario.id}>
                {destinatario.nome}
              </option>
            ))}
          </select>

          {!templateFixoConfigurado && (
            <>
              <label htmlFor="mensagemWhatsapp">Recado</label>
              <textarea
                id="mensagemWhatsapp"
                value={mensagem}
                onChange={(event) => setMensagem(event.target.value)}
                maxLength={900}
                rows={5}
                placeholder="Escreva o recado para os funcionários"
                disabled={enviando}
                required
              />
              <span className="whatsappContador">{mensagem.length}/900</span>
            </>
          )}

          <button
            className="whatsappEnviar"
            type="submit"
            disabled={!podeEnviarRecado}
          >
            {enviando ? "ENVIANDO..." : "ENVIAR RECADO"}
          </button>
        </form>

        {resultado && (
          <div className="whatsappResultado" role="status">
            <p>
              A API aceitou {resultado.aceitas} mensagem(ns); falhas:{" "}
              {resultado.falhas}.
            </p>
            {resultado.resultados
              .filter((item) => item.status === "falhou")
              .map((item) => (
                <p key={item.funcionario_id}>
                  {item.nome}: {item.erro}
                </p>
              ))}
          </div>
        )}

        <p className="whatsappNota">
          O envio usa a API da Twilio para WhatsApp. A confirmação da API não
          garante que a mensagem foi entregue ou lida.
        </p>
      </section>
    </Layout>
  );
}

export default WhatsApp;
