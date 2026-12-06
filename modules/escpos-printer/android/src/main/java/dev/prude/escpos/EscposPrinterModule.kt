package dev.prude.escpos

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.UUID

/**
 * Impresión ESC/POS por Bluetooth clásico (SPP), como la Fhrhig DVSU023 (§8). Solo usa impresoras
 * ya emparejadas en los ajustes de Android, así que no necesita permisos de ubicación ni de búsqueda.
 * Los bytes ya vienen armados desde JS: este módulo solo los entrega.
 */
class EscposPrinterModule : Module() {
  private val spp: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
  private val lock = Any()

  private val adapter
    get() = (appContext.reactContext?.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  @SuppressLint("MissingPermission")
  override fun definition() = ModuleDefinition {
    Name("EscposPrinter")

    Function("isEnabled") { adapter?.isEnabled == true }

    AsyncFunction("pairedDevices") {
      val bt = adapter ?: throw PrinterException("NO_BLUETOOTH", "Este celular no tiene Bluetooth")
      if (!bt.isEnabled) throw PrinterException("BLUETOOTH_OFF", "Enciende el Bluetooth")
      bt.bondedDevices.map { mapOf("address" to it.address, "name" to (it.name ?: it.address)) }
    }

    // Se ejecuta fuera del hilo principal; un solo trabajo a la vez para no mezclar tickets.
    AsyncFunction("print") { address: String, base64: String ->
      val bytes = Base64.decode(base64, Base64.DEFAULT)
      val bt = adapter ?: throw PrinterException("NO_BLUETOOTH", "Este celular no tiene Bluetooth")
      if (!bt.isEnabled) throw PrinterException("BLUETOOTH_OFF", "Enciende el Bluetooth")
      synchronized(lock) {
        val device = bt.getRemoteDevice(address)
        bt.cancelDiscovery()
        var socket: BluetoothSocket? = null
        try {
          socket = device.createRfcommSocketToServiceRecord(spp)
          socket.connect()
          val out = socket.outputStream
          // Bloques pequeños: algunas impresoras pierden datos si el búfer se llena.
          var i = 0
          while (i < bytes.size) {
            val end = minOf(i + 512, bytes.size)
            out.write(bytes, i, end - i)
            out.flush()
            i = end
          }
          // Cerrar de inmediato puede cortar lo que la impresora aún no recibe.
          Thread.sleep(400)
        } catch (e: IOException) {
          throw PrinterException("PRINTER_UNREACHABLE", "No se pudo conectar con la impresora. Revisa que esté encendida y cerca.")
        } finally {
          try { socket?.close() } catch (_: IOException) {}
        }
      }
    }
  }
}

class PrinterException(code: String, message: String) : CodedException(code, message, null)
