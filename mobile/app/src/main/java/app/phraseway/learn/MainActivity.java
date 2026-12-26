package app.phraseway.learn;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/** Let the browser handle IAP, media permissions and the user's existing Google session. */
public final class MainActivity extends Activity {
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent tab = new Intent(Intent.ACTION_VIEW,
            Uri.parse("https://phraseway-295242655046.asia-south1.run.app/"));
        tab.addCategory(Intent.CATEGORY_BROWSABLE);
        Bundle options = new Bundle();
        // A null session requests a Custom Tab without a pre-warmed browser service.
        options.putBinder("android.support.customtabs.extra.SESSION", null);
        options.putInt("android.support.customtabs.extra.TOOLBAR_COLOR", 0xff3659ed);
        tab.putExtras(options);
        try {
            startActivity(tab);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Install or enable Chrome to open Phraseway.", Toast.LENGTH_LONG).show();
        }
        finish();
    }
}
