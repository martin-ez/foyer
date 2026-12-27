package foyer.documents

import android.annotation.SuppressLint
import android.content.Context
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Stands in for a view that Android doesn't have yet. */
@SuppressLint("ViewConstructor")
internal class NothingYet(context: Context, appContext: AppContext) : ExpoView(context, appContext)
