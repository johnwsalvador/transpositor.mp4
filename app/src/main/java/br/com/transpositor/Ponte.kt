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

    /** Arquivo temporário vindo da interface (ex.: cliques da calibração). Devolve o endereço no último pedaço. */
    @JavascriptInterface
    fun arquivoTemp(nome: String, base64: String, primeiro: Boolean, ultimo: Boolean): String {
        val pasta = File(app.cacheDir, "temp").apply { mkdirs() }
        val f = File(pasta, nome.replace(Regex("[^\\w.-]"), "_"))
        java.io.FileOutputStream(f, !primeiro).use { it.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT)) }
        return if (ultimo) android.net.Uri.fromFile(f).toString() else ""
    }

    /** Toca um arquivo do aparelho pelo mesmo caminho de áudio das músicas (usado na calibração do atraso). */
    @JavascriptInterface
    fun tocarArquivoTeste(uri: String) = app.previa.tocar("teste", uri, 0)

    /** Por onde o som está saindo: "bluetooth", "fio" ou "alto-falante". */
    @JavascriptInterface
    fun saidaAudio(): String {
        val am = app.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
        val tipos = am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS).map { it.type }
        val bt = listOf(android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO, 26 /* BLE_HEADSET */, 27 /* BLE_SPEAKER */)
        val fio = listOf(android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES, android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET, android.media.AudioDeviceInfo.TYPE_USB_HEADSET)
        return when {
            tipos.any { it in bt } -> "bluetooth"
            tipos.any { it in fio } -> "fio"
            else -> "alto-falante"
        }
    }

    /** Recebe um arquivo da interface em pedaços (base64) e, no último, abre o "Enviar para…". */
    @JavascriptInterface
    fun arquivoParte(nome: String, base64: String, primeiro: Boolean, ultimo: Boolean, mime: String) {
        val pasta = File(app.cacheDir, "enviar").apply { mkdirs() }
        if (primeiro) pasta.listFiles()?.forEach { it.delete() }
        val limpo = nome.replace(Regex("[\\\\/:*?\"<>|]"), "").ifBlank { "gravacao" }
        val f = File(pasta, limpo)
        java.io.FileOutputStream(f, !primeiro).use { it.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT)) }
        if (ultimo) app.compartilharArquivo(f, mime)
    }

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
                    // título com "playback", "instrumental" ou "karaokê" já entra marcado como Playback
                    val ehPlayback = Regex("playback|play back|instrumental|karaok", RegexOption.IGNORE_CASE)
                        .containsMatchIn(meta.optString("title", ""))
                    put("momentos", if (ehPlayback) JSONArray().put("Playback") else JSONArray())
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

    // ------------------------------------------------------------ prévia (ouvir antes de importar)
    private val linksPrevia = java.util.concurrent.ConcurrentHashMap<String, Pair<String, Long>>()

    /** Toca um trecho da música do YouTube sem baixar. Resposta no evento "previa". */
    @JavascriptInterface
    fun ouvirPrevia(url: String, inicioSeg: Double): String {
        val tarefa = bib.novoId()
        filaRede.execute {
            try {
                esperarMotor()
                val agora = System.currentTimeMillis()
                val guardado = linksPrevia[url]
                val stream = if (guardado != null && agora - guardado.second < 3 * 3600_000L) guardado.first else {
                    val req = YoutubeDLRequest(url)
                    req.addOption("-f", "ba[ext=m4a]/ba/b")
                    req.addOption("-g")
                    req.addOption("--no-playlist")
                    val resp = YoutubeDL.getInstance().execute(req, null, null)
                    val link = resp.out.lines().firstOrNull { it.trim().startsWith("http") }?.trim()
                        ?: throw IllegalStateException("o YouTube não entregou o áudio")
                    linksPrevia[url] = link to agora
                    link
                }
                app.previa.tocar(url, stream, (inicioSeg * 1000).toLong())
                app.enviar("previa", JSONObject().put("tarefa", tarefa).put("ok", true).put("url", url))
            } catch (e: Exception) {
                app.enviar("previa", JSONObject().put("tarefa", tarefa).put("ok", false).put("mensagem", "Não consegui tocar a prévia: ${resumo(e)}"))
            }
        }
        return tarefa
    }

    @JavascriptInterface
    fun pararPrevia() = app.previa.parar()

    @JavascriptInterface
    fun pularPrevia(segundos: Double) = app.previa.pular((segundos * 1000).toLong())

    @JavascriptInterface
    fun estadoPrevia(): String = app.previa.estadoJson

    // ------------------------------------------------------------ sugestões de pesquisa (as mesmas do YouTube)
    private val filaSugestoes = Executors.newSingleThreadExecutor()

    @JavascriptInterface
    fun sugestoes(termo: String) {
        filaSugestoes.execute {
            try {
                val q = java.net.URLEncoder.encode(termo, "UTF-8")
                val con = (java.net.URL("https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=pt-BR&gl=BR&q=$q")
                    .openConnection() as java.net.HttpURLConnection).apply {
                    connectTimeout = 5000; readTimeout = 5000
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0")
                }
                val bytes = con.inputStream.use { it.readBytes() }
                val cs = Regex("charset=([\\w-]+)", RegexOption.IGNORE_CASE).find(con.contentType ?: "")?.groupValues?.get(1) ?: "UTF-8"
                con.disconnect()
                val txt = try { String(bytes, java.nio.charset.Charset.forName(cs)) } catch (e: Exception) { String(bytes, Charsets.UTF_8) }
                val lista = JSONArray(txt).optJSONArray(1) ?: JSONArray()
                app.enviar("sugestoes", JSONObject().put("termo", termo).put("itens", lista))
            } catch (e: Exception) {
                // sem internet: sem sugestões (o teclado continua sugerindo palavras)
            }
        }
    }

    /** Lê uma página da internet (para importar cifra pelo link). Resposta no evento "pagina". */
    @JavascriptInterface
    fun buscarPagina(url: String): String {
        val tarefa = bib.novoId()
        filaRede.execute {
            try {
                var endereco = url.trim()
                fun abrirCon(u: String) = (java.net.URL(u).openConnection() as java.net.HttpURLConnection).apply {
                    connectTimeout = 15000; readTimeout = 20000; instanceFollowRedirects = false
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
                    setRequestProperty("Accept", "text/html,application/xhtml+xml")
                    setRequestProperty("Accept-Language", "pt-BR,pt;q=0.9")
                }
                var con = abrirCon(endereco)
                var saltos = 0
                while (con.responseCode in 300..399 && saltos < 5) {
                    val loc = con.getHeaderField("Location") ?: break
                    endereco = java.net.URL(java.net.URL(endereco), loc).toString()
                    con.disconnect(); con = abrirCon(endereco); saltos++
                }
                if (con.responseCode != 200) throw IllegalStateException("o site respondeu ${con.responseCode}")
                val bytes = con.inputStream.use { ent ->
                    val saida = java.io.ByteArrayOutputStream(); val buf = ByteArray(32 * 1024); var total = 0
                    while (true) { val n = ent.read(buf); if (n < 0 || total > 4_000_000) break; saida.write(buf, 0, n); total += n }
                    saida.toByteArray()
                }
                val tipo = con.contentType ?: ""
                con.disconnect()
                val inicio = String(bytes, 0, minOf(bytes.size, 3000), Charsets.ISO_8859_1)
                val cs = Regex("charset=[\"']?([\\w-]+)", RegexOption.IGNORE_CASE).find(tipo)?.groupValues?.get(1)
                    ?: Regex("<meta[^>]+charset=[\"']?([\\w-]+)", RegexOption.IGNORE_CASE).find(inicio)?.groupValues?.get(1)
                    ?: "UTF-8"
                val html = try { String(bytes, java.nio.charset.Charset.forName(cs)) } catch (e: Exception) { String(bytes, Charsets.UTF_8) }
                app.enviar("pagina", JSONObject().put("tarefa", tarefa).put("ok", true).put("url", endereco).put("html", html))
            } catch (e: Exception) {
                app.enviar("pagina", JSONObject().put("tarefa", tarefa).put("ok", false).put("mensagem", "Não consegui abrir a página (${e.message})."))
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

    // ------------------------------------------------------------ dueto
    @JavascriptInterface
    fun vozRecebida(): String = app.consumirVozRecebida()

    @JavascriptInterface
    fun escolherVozDueto() = app.escolherVozDueto()

    @JavascriptInterface
    fun compartilharTexto(texto: String) = app.compartilharTexto(texto)

    // ------------------------------------------------------------ importar cifra pelo link copiado
    @JavascriptInterface
    fun lerAreaTransferencia(): String {
        var r = ""
        val trava = java.util.concurrent.CountDownLatch(1)
        app.runOnUiThread { try { r = app.lerAreaTransferencia() } catch (e: Exception) { } ; trava.countDown() }
        trava.await(2, java.util.concurrent.TimeUnit.SECONDS)
        return r
    }

    @JavascriptInterface
    fun cifraCompartilhada(): String = app.consumirCifraCompartilhada()
}
