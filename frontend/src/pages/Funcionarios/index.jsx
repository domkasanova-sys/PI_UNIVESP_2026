import { useEffect, useState, useRef } from "react";
import Layout from "../../components/Layout";
import api from "../../services/api";
import "./index.css";

function Funcionarios() {
  const [funcionarios, setFuncionarios] = useState([]);
  const [editandoId, setEditandoId] = useState(null);
  const inputNomeFiltro = useRef(null);
  const inputNome = useRef(null);
  const inputCargo = useRef(null);
  const inputUsuario = useRef(null);
  const inputWhatsapp = useRef(null);
  const inputWhatsappOptIn = useRef(null);
  const inputSenha = useRef(null);

  function validateFields() {
    const nome = inputNome.current.value.trim();
    const cargo = inputCargo.current.value.trim();
    const username = inputUsuario.current.value.trim();
    const senha = inputSenha.current.value;

    if (!nome || !cargo) {
      alert("Preencha nome e cargo!");
      return false;
    }

    if (username && !senha && !editandoId) {
      alert("Informe uma senha para o usuário.");
      return false;
    }

    if (!username && senha) {
      alert("Informe o usuário para definir uma senha.");
      return false;
    }

    if (senha && senha.length < 6) {
      alert("A senha deve ter pelo menos 6 caracteres.");
      return false;
    }

    if (inputWhatsappOptIn.current.checked && !inputWhatsapp.current.value.trim()) {
      alert("Cadastre um telefone antes de autorizar mensagens pelo WhatsApp.");
      return false;
    }

    return true;
  }

  async function carregarFuncionarios() {
    const { data } = await api.get("/funcionarios/admin");
    setFuncionarios(data);
  }

  async function buscarFuncionario() {
    const nome = inputNomeFiltro.current.value;

    if (!nome || nome.trim() === "") {
      carregarFuncionarios();
      return;
    }

    const { data } = await api.get("/funcionarios/admin", {
      params: { nome },
    });

    setFuncionarios(data);
  }

  async function gravarFuncionario() {
    if (!validateFields()) {
      return;
    }

    const dados = {
      nome: inputNome.current.value.trim(),
      cargo: inputCargo.current.value.trim(),
      username: inputUsuario.current.value.trim() || null,
      telefone_whatsapp: inputWhatsapp.current.value.trim() || null,
      whatsapp_opt_in: inputWhatsappOptIn.current.checked,
      senha: inputSenha.current.value || null,
    };

    try {
      if (editandoId) {
        await api.put(`/funcionarios/${editandoId}`, dados);
      } else {
        await api.post("/funcionarios/criar", dados);
      }

      alert(`Funcionário ${editandoId ? "atualizado" : "adicionado"} com sucesso!`);
      limparCampos();
      carregarFuncionarios();
    } catch (error) {
      alert(error.response?.data?.error || error.response?.data?.message || "Não foi possível salvar o funcionário.");
    }
  }

  async function deletarFuncionario(id) {
    try {
      const { data: resumo } = await api.get(
        `/funcionarios/${id}/exclusao-resumo`
      );
      const mensagem =
        `Excluir permanentemente ${resumo.nome}?\n\n` +
        `Tarefas em aberto: ${resumo.tarefas_abertas}\n` +
        `Tarefas concluídas: ${resumo.tarefas_concluidas}\n` +
        `Itens do checklist concluídos: ${resumo.itens_checklist_concluidos}\n` +
        `Registros de escala: ${resumo.escalas}\n\n` +
        "Os registros relacionados também serão apagados. Esta ação não pode ser desfeita.";

      if (!window.confirm(mensagem)) {
        return;
      }

      await api.delete(`/funcionarios/${id}`);
      alert("Funcionário e registros relacionados excluídos com sucesso!");
      carregarFuncionarios();
    } catch (error) {
      alert(error.response?.data?.error || error.response?.data?.message || "Não foi possível excluir o funcionário.");
    }
  }

  async function tornarAdmin(id) {
    await api.put(`/funcionarios/${id}/admin`, {
      is_admin: true,
    });
    alert("Funcionário promovido a admin com sucesso!");
    carregarFuncionarios();
  }

  function editarFuncionario(funcionario) {
    setEditandoId(funcionario.id);
    inputNome.current.value = funcionario.nome;
    inputCargo.current.value = funcionario.cargo;
    inputUsuario.current.value = funcionario.username || "";
    inputWhatsapp.current.value = funcionario.telefone_whatsapp || "";
    inputWhatsappOptIn.current.checked = funcionario.whatsapp_opt_in === true;
    inputSenha.current.value = "";
  }

  function limparCampos() {
    setEditandoId(null);
    inputNome.current.value = "";
    inputCargo.current.value = "";
    inputUsuario.current.value = "";
    inputWhatsapp.current.value = "";
    inputWhatsappOptIn.current.checked = false;
    inputSenha.current.value = "";
  }

  useEffect(() => {
    let ativo = true;

    api.get("/funcionarios/admin").then(({ data }) => {
      if (ativo) {
        setFuncionarios(data);
      }
    });

    return () => {
      ativo = false;
    };
  }, []);

  return (
    <Layout title="Gestão - Funcionários" ativo="Gestão de Funcionários">
      <div className="funcionariosContainer">
        <div className="buscaContainer">
          <label className="buscaLabel">Buscar Funcionário</label>
          <div className="buscaInputContainer">
            <span className="buscaIcone">🔍</span>
            <input
              className="buscaInput"
              type="text"
              placeholder="Nome do funcionário"
              ref={inputNomeFiltro}
              onChange={buscarFuncionario}
            />
          </div>
        </div>

        <h2 className="titleSection">
          {editandoId ? "Editar funcionário" : "Adicionar funcionários"}
        </h2>

        <div className="inputsContainer">
          <input
            className="inputForm"
            name="nome"
            placeholder="Nome *"
            ref={inputNome}
          />
          <input
            className="inputForm"
            name="cargo"
            placeholder="Cargo *"
            ref={inputCargo}
          /><input
            className="inputForm"
            name="usuario"
            placeholder="Usuário (opcional)"
            ref={inputUsuario}
          />
          <input
            className="inputForm"
            name="telefone_whatsapp"
            type="tel"
            placeholder="WhatsApp, ex.: +55 11 99999-9999"
            maxLength={32}
            autoComplete="tel"
            ref={inputWhatsapp}
          />
          <label className="whatsappConsentimento">
            <input
              type="checkbox"
              name="whatsapp_opt_in"
              ref={inputWhatsappOptIn}
            />
            <span>
              Funcionário autorizou mensagens pelo WhatsApp
              <small>Marque somente após confirmar a autorização com o funcionário.</small>
            </span>
          </label>
          <input
            className="inputForm"
            name="senha"
            type="password"
            placeholder={editandoId ? "Nova senha (opcional)" : "Senha (opcional)"}
            ref={inputSenha}
            autoComplete="new-password"
          />
          <button className="btnAdicionar" onClick={gravarFuncionario}>
            {editandoId ? "Salvar" : "Adicionar"}
          </button>
          {editandoId && (
            <button className="btnCancelar" onClick={limparCampos}>
              Cancelar
            </button>
          )}
        </div>

        <table className="tabela">
          <thead>
            <tr className="tabelaHeader">
              <th className="th">Nome</th>
              <th className="th">Cargo</th>
              <th className="th">Usuário</th>
              <th className="th">WhatsApp</th>
              <th className="th">Autorização</th>
              <th className="th">Ações</th>
            </tr>
          </thead>
          <tbody>
            {funcionarios.map((funcionario) => (
              <tr key={funcionario.id} className="tabelaLinha">
                <td className="td">{funcionario.nome}{funcionario.is_admin && <span className="adminBadge"> (ADMIN) </span>}</td>
                <td className={`td ${!funcionario.cargo ? "semCargo" : ""}`}>
                  {funcionario.cargo || "SEM CARGO"}
                </td>
                <td
                  className={`td ${!funcionario.username ? "naoAutenticado" : ""}`}
                >
                  {funcionario.username || "NÃO CADASTRADO"}
                </td>
                <td className="td">
                  {funcionario.telefone_whatsapp || "NÃO CADASTRADO"}
                </td>
                <td className="td">
                  {funcionario.whatsapp_opt_in ? "AUTORIZADO" : "NÃO AUTORIZADO"}
                </td>
                <td className="td">
                  <div className="acoes">
                    {funcionario.username && !funcionario.is_admin ? (
                      <button
                        className="btnAdmin"
                        onClick={() => tornarAdmin(funcionario.id)}
                      >
                        Tornar admin
                      </button>
                    ) : null}
                    <button
                      className="btnEditar"
                      onClick={() => editarFuncionario(funcionario)}
                    >
                      Editar
                    </button>
                    <button
                      className="btnExcluir"
                      onClick={() => deletarFuncionario(funcionario.id)}
                    >
                      Excluir
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}

export default Funcionarios;
