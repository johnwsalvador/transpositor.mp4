package br.com.transpositor

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/** Músicas guardadas no próprio celular: uma pasta por música com midia.* , midia.jpg e info.json. */
class Biblioteca(context: Context) {

    val raiz: File = File(context.filesDir, "biblioteca").apply { mkdirs() }

    private val extensoesMidia = setOf("mp4", "m4a", "mp3", "webm", "opus", "ogg", "wav", "aac", "flac", "mkv")

    /** Campos que a interface pode alterar. */
    private val camposEditaveis = setOf("momentos", "semitons", "inicio", "fim", "tomOriginal", "titulo", "cifra", "ajusteCifra", "foraCulto")

    fun novoId(): String = UUID.randomUUID().toString().replace("-", "").take(10)

    fun pasta(id: String): File {
        val p = File(raiz, id).canonicalFile
        require(p.parentFile == raiz.canonicalFile) { "id inválido" }
        return p
    }

    fun midia(id: String): File? =
        pasta(id).listFiles()?.firstOrNull { it.nameWithoutExtension == "midia" && it.extension.lowercase() in extensoesMidia }

    fun lerInfo(id: String): JSONObject? {
        val arq = File(pasta(id), "info.json")
        if (!arq.exists()) return null
        return try {
            completar(id, JSONObject(arq.readText()))
        } catch (e: Exception) {
            null
        }
    }

    private fun completar(id: String, info: JSONObject): JSONObject {
        info.put("id", id)
        if (!info.has("momentos")) info.put("momentos", JSONArray())
        if (!info.has("semitons")) info.put("semitons", 0)
        if (!info.has("tomOriginal")) info.put("tomOriginal", "")
        val p = pasta(id)
        info.put("capa", if (File(p, "midia.jpg").exists()) "https://appassets.androidplatform.net/biblioteca/$id/midia.jpg" else "")
        val m = midia(id)
        info.put("arquivo", m?.name ?: "")
        info.put("tamanhoMb", if (m != null) Math.round(m.length() / 100_000.0) / 10.0 else 0.0)
        info.put("video", (m?.extension?.lowercase() ?: "") in setOf("mp4", "webm", "mkv"))
        return info
    }

    fun salvarInfo(id: String, info: JSONObject) {
        val limpo = JSONObject(info.toString())
        listOf("id", "capa", "arquivo", "tamanhoMb", "video").forEach { limpo.remove(it) }
        File(pasta(id), "info.json").writeText(limpo.toString(2))
    }

    fun listar(): JSONArray {
        val itens = raiz.listFiles()
            ?.filter { it.isDirectory && File(it, "info.json").exists() && midia(it.name) != null }
            ?.sortedByDescending { File(it, "info.json").lastModified() }
            ?: emptyList()
        val arr = JSONArray()
        itens.forEach { p -> lerInfo(p.name)?.let { arr.put(it) } }
        return arr
    }

    fun atualizar(id: String, campos: JSONObject): JSONObject {
        val info = lerInfo(id) ?: throw IllegalArgumentException("Música não encontrada")
        val chaves = campos.keys()
        while (chaves.hasNext()) {
            val k = chaves.next()
            if (k in camposEditaveis) info.put(k, campos.get(k))
        }
        val arq = File(pasta(id), "info.json")
        val data = arq.lastModified()
        salvarInfo(id, info)
        // a Biblioteca é ordenada pela data do info.json: mudanças em lote não podem embaralhá-la
        if (campos.optBoolean("manterOrdem")) arq.setLastModified(data)
        return lerInfo(id)!!
    }

    fun apagar(id: String) {
        pasta(id).deleteRecursively()
    }
}
