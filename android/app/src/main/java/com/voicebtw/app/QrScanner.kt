package com.voicebtw.app

import android.Manifest
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.Executors

/**
 * Full-screen QR scanner (CameraX preview + ML Kit barcode detection).
 * Used from Settings → "Scan QR code": point at the QR the Voice BTW backend
 * prints at startup and the app connects to that backend (→ OpenCode).
 */
@Composable
fun QrScannerDialog(onClose: () -> Unit, onCode: (String) -> Unit) {
    BackHandler { onClose() }
    val context = LocalContext.current
    var hasCam by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    var denied by remember { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        hasCam = granted
        denied = !granted
    }
    LaunchedEffect(Unit) {
        if (!hasCam) launcher.launch(Manifest.permission.CAMERA)
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (hasCam) {
            QrCameraPreview(onCode = onCode)
        } else if (denied) {
            Column(
                Modifier.align(Alignment.Center).padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    "Camera permission is needed to scan the QR code.",
                    color = Color.White,
                    fontFamily = MonoFont,
                    fontSize = 15.sp,
                )
                SpacerHeight()
                Text(
                    "Allow camera",
                    color = Color(0xFFFAB283),
                    fontFamily = MonoFont,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                    modifier = Modifier
                        .clickable { launcher.launch(Manifest.permission.CAMERA) }
                        .padding(12.dp),
                )
            }
        } else {
            Text(
                "Requesting camera permission…",
                color = Color.White,
                fontFamily = MonoFont,
                fontSize = 15.sp,
                modifier = Modifier.align(Alignment.Center),
            )
        }

        // scan frame
        Box(
            Modifier
                .align(Alignment.Center)
                .size(260.dp)
                .clip(RoundedCornerShape(16.dp))
                .border(2.dp, Color(0xFFFAB283), RoundedCornerShape(16.dp)),
        )
        Text(
            "Point at the Voice BTW QR code",
            color = Color.White,
            fontFamily = MonoFont,
            fontSize = 15.sp,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 48.dp),
        )
        Text(
            "close",
            color = Color.White,
            fontFamily = MonoFont,
            fontSize = 15.sp,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .clickable { onClose() }
                .padding(20.dp)
                .semantics { contentDescription = "Close scanner" },
        )
    }
}

@Composable
private fun SpacerHeight() {
    Box(Modifier.size(16.dp))
}

/**
 * The scanner runs in a Dialog, whose context is a wrapper around the activity —
 * a hard `as ComponentActivity` cast crashes the app on open. Unwrap instead.
 */
private fun findLifecycleOwner(context: Context): LifecycleOwner? {
    var ctx: Context? = context
    while (ctx != null) {
        if (ctx is LifecycleOwner) return ctx
        ctx = (ctx as? ContextWrapper)?.baseContext
    }
    return null
}

@Composable
private fun QrCameraPreview(onCode: (String) -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = remember(context) { findLifecycleOwner(context) }
    val previewView = remember { PreviewView(context).apply { scaleType = PreviewView.ScaleType.FILL_CENTER } }
    val analyzerExecutor = remember { Executors.newSingleThreadExecutor() }
    var handled by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        onDispose {
            analyzerExecutor.shutdown()
        }
    }

    LaunchedEffect(Unit) {
        val providerFuture = ProcessCameraProvider.getInstance(context)
        providerFuture.addListener({
            try {
                val provider = providerFuture.get()
                val options = com.google.mlkit.vision.barcode.BarcodeScannerOptions.Builder()
                    .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                    .build()
                val scanner = BarcodeScanning.getClient(options)
                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                analysis.setAnalyzer(analyzerExecutor) { imageProxy ->
                    try {
                        val mediaImage = imageProxy.image
                        if (mediaImage != null && !handled) {
                            val input = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)
                            scanner.process(input)
                                .addOnSuccessListener { barcodes ->
                                    val raw = barcodes.firstOrNull { !it.rawValue.isNullOrBlank() }?.rawValue
                                    if (raw != null && !handled) {
                                        handled = true
                                        onCode(raw)
                                    }
                                }
                                .addOnFailureListener { imageProxy.close() }
                                .addOnCompleteListener { imageProxy.close() }
                        } else {
                            imageProxy.close()
                        }
                    } catch (e: Exception) {
                        imageProxy.close()
                    }
                }
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }
                provider.unbindAll()
                val owner = lifecycleOwner
                if (owner != null) {
                    provider.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
                }
            } catch (e: Exception) {
                // Camera unavailable (e.g. no camera on an emulator): the close button still works.
            }
        }, ContextCompat.getMainExecutor(context))
    }

    AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
}
