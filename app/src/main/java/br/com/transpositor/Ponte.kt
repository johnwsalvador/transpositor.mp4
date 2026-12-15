package br.com.transpositor

import android.webkit.JavascriptInterface
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** Funções que a interface (JavaScript) chama no lado nativo. Nome no JS: window.Nativo */
class Ponte(private val app: MainActivity) {

    private val bib get() = app.biblioteca
    private val motor get() = app.motor
    private val filaRede = Executors.newFixedThreadPool(2)

    // ------------------------------------------------------------ estado
    @JavascriptInterface
    fun pronto(): Boolean = app.motorYoutubePronto

    @JavascriptInterface
    fun versao(): String = app.packageManager.getPackageInfo(app.packageName, 0).versionName ?: ""

    // ------------------------------------------------------------ atualização do app
    @JavascriptInterface
    fun verificarAtualizacao(silencioso: Boolean) = app.atualizador.verificar(silencioso)

    @JavascriptInterface
    fun instalarAtualizacao() = app.atualizador.baixarEInstalar()

    @JavascriptInterface
    fun linkCompartilhado(): String = app.consumirLinkCompartilhado() ?: ""

    // ------------------------------------------------------------ biblioteca
    @JavascriptInterface
    fun biblioteca(): String = bib.listar().toString()

    @JavascriptInterface
    fun atualizarInfo(id: String, json: String): String = try {
        bib.atualizar(id, JSONObject(json)).toString()
    } catch (e: Exception) {
        JSONObject().put("erro", e.message ?: "erro").toString()
    }

    @JavascriptInterface
    fun apagar(id: String) {
        if (motor.tocandoId() == id) motor.pararSuave(300)
        bib.apagar(id)
    }

    @JavascriptInterface
    fun compartilhar(id: String) = app.compartilhar(id)

    @JavascriptInterface
    fun salvarEmDownloads(id: String): String = app.salvarEmDownloads(id)

    @JavascriptInterface
    fun importarArquivo() = app.escolherArquivo()

    @JavascriptInterface
    fun importarPacoteCifras() = app.escolherPacoteCifras()

    @JavascriptInterface
    fun baixarPacoteCifras() = app.baixarPacoteGithub()

    // ------------------------------------------------------------ YouTube
    @JavascriptInterface
    fun procurar(termo: String): String {
        val tarefa = bib.novoId()
        filaRede.execute {
            try {
                esperarMotor()
                val req = YoutubeDLRequest("ytsearch15:$termo")
                req.addOption("--flat-playlist")
                req.addOption("-J")
                val resp = YoutubeDL.getInstance().execute(req, null, null)
                val info = JSONObject(resp.out)
                val itens = JSONArray()
                val entradas = info.optJSONArray("entries") ?: JSONArray()
                for (i in 0 until entradas.length()) {
                    val e = entradas.getJSONObject(i)
                    val vid = e.optString("id")
                    if (vid.isEmpty() || e.optString("ie_key", "Youtube") != "Youtube") continue
                    itens.put(JSONObject().apply {
                        put("id", vid)
                        put("titulo", e.optString("title", "Sem título"))
                        put("canal", e.optString("channel", e.optString("uploader", "")))
                        put("duracao", e.optDouble("duration", 0.0))
                        put("capa", "https://i.ytimg.com/vi/$vid/hqdefault.jpg")
                        put("url", "https://www.youtube.com/watch?v=$vid")
                    })
                }
                app.enviar("resultados", JSONObject().put("tarefa", tarefa).put("itens", itens))
            } catch (e: Exception) {
                app.enviar("erro", JSONObject().put("tarefa", tarefa).put("mensagem", "Não foi possível buscar: ${resumo(e)}"))
            }
        }
        return tarefa
    }

    /** formato: "mp4" (vídeo até 720p) ou "audio" (só áudio, arquivo menor). */
    @JavascriptInterface
    fun baixar(url: String, formato: String): String {
        val tarefa = bib.novoId()
        filaRede.execute {
            val id = bib.novoId()
            val pasta = bib.pasta(id).apply { mkdirs() }
            try {
                esperarMotor()
                val req = YoutubeDLRequest(url)
                if (formato == "audio") {
                    req.addOption("-f", "ba[ext=m4a]/ba")
                } else {
                    req.addOption("-f", "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b")
                    req.addOption("--merge-output-format", "mp4")
                }
                req.addOption("--no-playlist")
                req.addOption("--write-thumbnail")
                req.addOption("--convert-thumbnails", "jpg")
                req.addOption("--no-simulate")
                req.addOption("--dump-json")
                req.addOption("-o", File(pasta, "midia.%(ext)s").absolutePath)
                val resp = YoutubeDL.getInstance().execute(req, tarefa) { progresso, _, _ ->
                    app.enviar("progresso", JSONObject().put("tarefa", tarefa).put("progresso", progresso.toDouble()))
                }
                val linhaJson = resp.out.lines().lastOrNull { it.trimStart().startsWith("{") }
                val meta = if (linhaJson != null) JSONObject(linhaJson) else JSONObject()
                if (bib.midia(id) == null) throw IllegalStateException("o download terminou sem arquivo")
                val info = JSONObject().apply {
                    put("titulo", meta.optString("title", "Sem título"))
                    put("canal", meta.optString("channel", meta.optString("uploader", "")))
                    put("duracao", meta.optDouble("duration", 0.0))
                    put("url", url)
                    put("momentos", JSONArray())
                    put("semitons", 0)
                    put("tomOriginal", "")
                    put("criado", System.currentTimeMillis())
                }
                bib.salvarInfo(id, info)
                app.enviar("baixado", JSONObject().put("tarefa", tarefa).put("musica", bib.lerInfo(id)))
            } catch (e: Exception) {
                pasta.deleteRecursively()
                app.enviar("erro", JSONObject().put("tarefa", tarefa).put("mensagem", "Não foi possível baixar: ${resumo(e)}"))
            }
        }
        return tarefa
    }

    @JavascriptInterface
    fun cancelar(tarefa: String) {
        try {
            YoutubeDL.getInstance().destroyProcessById(tarefa)
        } catch (e: Exception) {
            // processo já terminou
        }
    }

    @JavascriptInterface
    fun atualizarMotorYoutube() = app.atualizarYoutube(true)

    private fun esperarMotor() {
        var n = 0
        while (!app.motorYoutubePronto && n < 600) { Thread.sleep(100); n++ }
        if (!app.motorYoutubePronto) throw IllegalStateException("o motor do YouTube ainda está iniciando")
    }

    private fun resumo(e: Exception): String {
        val msg = (e.message ?: e.javaClass.simpleName).lines().filter { it.isNotBlank() }
        val erro = msg.lastOrNull { it.contains("ERROR", true) } ?: msg.lastOrNull() ?: "erro"
        return erro.replace(Regex("^.*ERROR:\\s*"), "").take(220)
    }

    // ------------------------------------------------------------ tocador
    @JavascriptInterface
    fun tocar(id: String, fadeMs: Int, transicao: Boolean): Boolean {
        val info = bib.lerInfo(id) ?: return false
        val arq = bib.midia(id) ?: return false
        val inicio = (info.optDouble("inicio", 0.0) * 1000).toLong()
        val fim = (info.optDouble("fim", 0.0) * 1000).toLong()
        motor.tocar(id, arq, info.optDouble("semitons", 0.0).toFloat(), inicio, fim, fadeMs.toLong(), transicao)
        return true
    }

    @JavascriptInterface
    fun alternar() = motor.alternar()

    @JavascriptInterface
    fun parar(fadeMs: Int) = motor.pararSuave(fadeMs.toLong())

    @JavascriptInterface
    fun posicao(segundos: Double) = motor.buscarPosicao((segundos * 1000).toLong())

    @JavascriptInterface
    fun volume(v: Double) = motor.volume(v.toFloat())

    @JavascriptInterface
    fun tom(semitons: Double) = motor.tom(semitons.toFloat())

    @JavascriptInterface
    fun marcarA(): Double = motor.marcarA() / 1000.0

    @JavascriptInterface
    fun marcarB(): Double = motor.marcarB().let { if (it < 0) -1.0 else it / 1000.0 }

    @JavascriptInterface
    fun loop(ligar: Boolean): Boolean = motor.loop(ligar)

    @JavascriptInterface
    fun estado(): String = motor.estadoJson
}
