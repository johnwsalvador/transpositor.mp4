package br.com.transpositor

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import org.json.JSONObject
import java.io.File
import kotlin.math.pow

/**
 * Motor de áudio do culto: dois tocadores para transição suave (crossfade),
 * tom em tempo real (sem mudar a velocidade), fades e loop A-B.
 * Todos os métodos públicos podem ser chamados de qualquer thread.
 */
class Motor(context: Context, private val aoMudarTocando: (Boolean) -> Unit) {

    private class Rampa(val de: Float, val para: Float, val inicio: Long, val duracao: Long, val aoFim: (() -> Unit)?)

    private val principal = Handler(Looper.getMainLooper())
    private val decks: Array<ExoPlayer> = Array(2) {
        ExoPlayer.Builder(context).build().apply {
            // false: os dois tocadores precisam soar juntos durante a transição
            setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                false
            )
        }
    }
    private val ganho = floatArrayOf(0f, 0f)
    private val rampas = arrayOfNulls<Rampa>(2)

    private var atual = 0
    private var volumeGeral = 1f
    private var semitons = 0f
    private var musicaId: String? = null
    private var clipInicio = 0L // ms absolutos onde o trecho começa
    private var loopA: Long? = null
    private var loopB: Long? = null
    private var loopLigado = false
    private var emendando = false
    private var tocandoAntes = false

    @Volatile
    var estadoJson: String = "{}"
        private set

    private val relogio = object : Runnable {
        override fun run() {
            passo()
            principal.postDelayed(this, 25)
        }
    }

    init {
        principal.post(relogio)
    }

    private fun naPrincipal(bloco: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) bloco() else principal.post(bloco)
    }

    private fun fator(s: Float) = 2.0.pow(s / 12.0).toFloat()

    private fun rampa(deck: Int, para: Float, ms: Long, aoFim: (() -> Unit)? = null) {
        rampas[deck] = Rampa(ganho[deck], para, SystemClock.uptimeMillis(), ms.coerceAtLeast(20), aoFim)
    }

    private fun aplicarVolume(deck: Int) {
        decks[deck].volume = (ganho[deck] * volumeGeral).coerceIn(0f, 1f)
    }

    private fun passo() {
        val agora = SystemClock.uptimeMillis()
        for (d in 0..1) {
            val r = rampas[d] ?: continue
            val t = ((agora - r.inicio).toFloat() / r.duracao).coerceIn(0f, 1f)
            ganho[d] = r.de + (r.para - r.de) * t
            aplicarVolume(d)
            if (t >= 1f) {
                rampas[d] = null
                r.aoFim?.invoke()
            }
        }
        val p = decks[atual]
        val posAbs = clipInicio + p.currentPosition.coerceAtLeast(0)

        // loop A-B: abaixa rápido, volta ao A e sobe de novo
        val a = loopA
        val b = loopB
        if (loopLigado && !emendando && a != null && b != null && p.isPlaying && posAbs >= b - 60) {
            emendando = true
            val deck = atual
            rampa(deck, 0f, 50) {
                decks[deck].seekTo((a - clipInicio).coerceAtLeast(0))
                rampa(deck, 1f, 90) { emendando = false }
            }
        }

        val tocando = p.isPlaying || (p.playWhenReady && p.playbackState == Player.STATE_BUFFERING)
        if (tocando != tocandoAntes) {
            tocandoAntes = tocando
            aoMudarTocando(tocando)
        }
        val dur = if (p.duration == C.TIME_UNSET) 0L else p.duration
        estadoJson = JSONObject().apply {
            put("id", musicaId ?: "")
            put("pos", posAbs)
            put("inicio", clipInicio)
            put("fim", clipInicio + dur)
            put("tocando", tocando)
            put("terminou", p.playbackState == Player.STATE_ENDED)
            put("loopA", a ?: -1)
            put("loopB", b ?: -1)
            put("loop", loopLigado)
            put("semitons", semitons.toDouble())
            put("volume", volumeGeral.toDouble())
        }.toString()
    }

    /** Toca uma música. Com transicao=true e outra tocando, faz crossfade. */
    fun tocar(id: String, arquivo: File, semitons: Float, inicioMs: Long, fimMs: Long, fadeMs: Long, transicao: Boolean) = naPrincipal {
        val antigo = atual
        val haviaTocando = musicaId != null && decks[antigo].isPlaying
        if (haviaTocando && transicao) {
            rampa(antigo, 0f, fadeMs) { decks[antigo].pause() }
            atual = 1 - atual
        } else if (haviaTocando) {
            decks[antigo].pause()
            rampas[antigo] = null
        }
        val clip = MediaItem.ClippingConfiguration.Builder()
            .setStartPositionMs(inicioMs.coerceAtLeast(0))
            .setEndPositionMs(if (fimMs > inicioMs) fimMs else C.TIME_END_OF_SOURCE)
            .build()
        val item = MediaItem.Builder().setUri(Uri.fromFile(arquivo)).setClippingConfiguration(clip).build()
        val p = decks[atual]
        rampas[atual] = null
        ganho[atual] = 0f
        aplicarVolume(atual)
        p.setMediaItem(item)
        p.prepare()
        this.semitons = semitons
        p.playbackParameters = PlaybackParameters(1f, fator(semitons))
        p.playWhenReady = true
        musicaId = id
        clipInicio = inicioMs.coerceAtLeast(0)
        loopA = null; loopB = null; loopLigado = false; emendando = false
        rampa(atual, 1f, if (haviaTocando && transicao) fadeMs else minOf(fadeMs, 1500L))
    }

    fun alternar() = naPrincipal {
        val p = decks[atual]
        if (musicaId == null) return@naPrincipal
        if (p.isPlaying) {
            val deck = atual
            rampa(deck, 0f, 500) { decks[deck].pause() }
        } else {
            if (p.playbackState == Player.STATE_ENDED) p.seekTo(0)
            p.play()
            rampa(atual, 1f, 500)
        }
    }

    fun pararSuave(fadeMs: Long) = naPrincipal {
        if (musicaId == null) return@naPrincipal
        val deck = atual
        rampa(deck, 0f, fadeMs) {
            decks[deck].pause()
            val volta = if (loopLigado) (loopA ?: clipInicio) else clipInicio
            decks[deck].seekTo((volta - clipInicio).coerceAtLeast(0))
        }
    }

    fun buscarPosicao(posAbsMs: Long) = naPrincipal {
        decks[atual].seekTo((posAbsMs - clipInicio).coerceAtLeast(0))
    }

    fun volume(v: Float) = naPrincipal {
        volumeGeral = v.coerceIn(0f, 1f)
        aplicarVolume(0); aplicarVolume(1)
    }

    fun tom(s: Float) = naPrincipal {
        semitons = s
        decks[atual].playbackParameters = PlaybackParameters(1f, fator(s))
    }

    fun marcarA(): Long {
        val pos = posicaoAtual()
        naPrincipal {
            loopA = pos
            val b = loopB
            if (b != null && b <= pos) loopB = null
        }
        return pos
    }

    /** Retorna -1 se o B ficar menos de 2 s depois do A. */
    fun marcarB(): Long {
        val pos = posicaoAtual()
        val a = loopA ?: return -1
        if (pos - a < 2000) return -1
        naPrincipal { loopB = pos }
        return pos
    }

    fun loop(ligar: Boolean): Boolean {
        if (ligar && (loopA == null || loopB == null)) return false
        naPrincipal { loopLigado = ligar }
        return true
    }

    private fun posicaoAtual(): Long = try {
        JSONObject(estadoJson).optLong("pos", 0)
    } catch (e: Exception) {
        0
    }

    fun tocandoId(): String? = musicaId

    fun liberar() = naPrincipal {
        principal.removeCallbacks(relogio)
        decks.forEach { it.release() }
    }
}
