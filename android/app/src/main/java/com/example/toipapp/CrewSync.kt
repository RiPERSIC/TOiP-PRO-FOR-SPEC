package com.example.toipapp

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.IOException
import java.util.concurrent.CancellationException
import java.util.concurrent.TimeUnit

/**
 * Periodic background synchronization through the existing repository and durable outbox.
 *
 * A fresh WorkManager process has no in-memory login; [AppSession.resumeBackground] restores
 * the saved refresh token just for this pass and [AppSession.releaseBackground] removes it
 * afterwards. Pending operations keep their Idempotency-Key, so a retry cannot duplicate a
 * start, completion, awaiting-parts transition or photo upload.
 */
class CrewSyncWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
    override fun doWork(): Result {
        val live = AppSession.current
        val session = live ?: AppSession.resumeBackground(applicationContext) ?: return Result.success()
        return try {
            ApiRepairRepository(applicationContext).use { repository ->
                repository.sync(session)
                val orders = repository.orders(session)
                NotificationCenter.observe(applicationContext, session, orders)
            }
            Result.success()
        } catch (_: CancellationException) {
            Result.success()
        } catch (error: IOException) {
            Result.retry()
        } catch (error: ApiException) {
            if (error.status == 401 && live == null) BackgroundAuth.clear(applicationContext)
            if (error.status >= 500) Result.retry() else Result.success()
        } catch (_: Exception) {
            Result.success()
        } finally {
            if (live == null) AppSession.releaseBackground(session)
        }
    }
}

object CrewSync {
    private const val PERIODIC_WORK = "toir-crew-sync"

    /** WorkManager enforces the 15-minute minimum for periodic work. */
    fun schedule(context: Context) {
        val request = PeriodicWorkRequestBuilder<CrewSyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
            )
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .addTag("toir-sync")
            .build()
        WorkManager.getInstance(context)
            .enqueueUniquePeriodicWork(PERIODIC_WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    fun cancel(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK)
    }
}
