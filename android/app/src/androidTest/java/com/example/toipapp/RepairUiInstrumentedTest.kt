package com.example.toipapp
import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.*
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test
import org.junit.Assume.assumeTrue
import org.junit.Assert.*
import org.junit.runner.RunWith
@RunWith(AndroidJUnit4::class)
class RepairUiInstrumentedTest {
 @Test fun realServerRepairWithBeforeAndAfterPhotos() {
  val args=InstrumentationRegistry.getArguments()
  val orderId=args.getString("apiOrderId")
  assumeTrue("Укажите выделенную тестовую заявку apiOrderId", !orderId.isNullOrBlank())
  val context=InstrumentationRegistry.getInstrumentation().targetContext
  val session=AppSession.login(context,args.getString("apiUrl")!!,args.getString("apiEmail")!!,args.getString("apiPassword")!!)
  fun photo(name:String,color:Int):java.io.File {
   val file=java.io.File(context.cacheDir,name)
   val bitmap=android.graphics.Bitmap.createBitmap(8,8,android.graphics.Bitmap.Config.ARGB_8888)
   bitmap.eraseColor(color)
   file.outputStream().use { bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG,90,it) }
   bitmap.recycle(); return file
  }
  try {
   ApiRepairRepository(context).use { repo ->
    repo.orders(session)
    repo.addPhoto(session,orderId!!,photo("before-e2e.jpg",android.graphics.Color.RED).path,PhotoKind.BEFORE)
    repo.start(session,orderId)
    repo.addPhoto(session,orderId,photo("after-e2e.jpg",android.graphics.Color.GREEN).path,PhotoKind.AFTER)
    repo.complete(session,orderId,"Android integration: repair and inspection completed")
    repo.sync(session)
    val actual=ApiClient.request("GET","/work-orders/$orderId") as org.json.JSONObject
    assertEquals("completed",actual.getJSONObject("workOrder").getString("status"))
    val photos=ApiClient.request("GET","/work-orders/$orderId/photos") as org.json.JSONArray
    assertEquals(2,photos.length())
    assertTrue(repo.operations(session).filter { it.orderId==orderId }.all { it.state==QueueState.SYNCED })
   }
  } finally { AppSession.logout(context) }
 }
 @Test fun signedOutUserMustAuthenticate() {
  val context=InstrumentationRegistry.getInstrumentation().targetContext
  AppSession.current=null
  ActivityScenario.launch<MainActivity>(Intent(context,MainActivity::class.java)).use {
   onView(withId(R.id.user_login)).check(matches(isDisplayed()))
   onView(withId(R.id.user_passwords)).check(matches(isDisplayed()))
   onView(withId(R.id.button_switch_mode)).check(matches(withEffectiveVisibility(Visibility.GONE)))
  }
 }
 @Test fun realServerLoginAndOrders() {
  val args=InstrumentationRegistry.getArguments()
  val endpoint=args.getString("apiUrl")
  val email=args.getString("apiEmail")
  val password=args.getString("apiPassword")
  assumeTrue("Для интеграционной проверки укажите apiUrl/apiEmail/apiPassword", endpoint!=null && email!=null && password!=null)
  val context=InstrumentationRegistry.getInstrumentation().targetContext
  try {
   val session=AppSession.login(context,endpoint!!,email!!,password!!)
   assertTrue(session.userId.isNotBlank())
   ApiRepairRepository(context).use { repo ->
    val orders=repo.orders(session)
    if(session.apiRole=="brigade_member") assertTrue(orders.all { it.crewId==session.crewId })
    orders.firstOrNull()?.let { assertNotNull(repo.order(session,it.id)) }
   }
  } finally { AppSession.logout(context) }
 }
}
