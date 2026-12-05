package com.dht.mobile

import android.content.Context
import com.lynx.tasm.provider.AbsTemplateProvider
import java.io.ByteArrayOutputStream
import java.io.IOException

class DhtTemplateProvider(context: Context) : AbsTemplateProvider() {
    private val appContext = context.applicationContext

    override fun loadTemplate(uri: String, callback: Callback) {
        Thread {
            try {
                appContext.assets.open(uri).use { input ->
                    ByteArrayOutputStream().use { output ->
                        val buffer = ByteArray(8192)
                        var length = input.read(buffer)
                        while (length >= 0) {
                            output.write(buffer, 0, length)
                            length = input.read(buffer)
                        }
                        callback.onSuccess(output.toByteArray())
                    }
                }
            } catch (error: IOException) {
                callback.onFailed(error.message)
            }
        }.start()
    }
}
