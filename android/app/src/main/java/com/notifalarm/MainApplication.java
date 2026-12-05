package com.notifalarm;

import android.app.Application;
import android.content.pm.ApplicationInfo;
import com.facebook.react.PackageList;
import com.facebook.react.ReactApplication;
import com.facebook.react.ReactHost;
import com.facebook.react.ReactNativeApplicationEntryPoint;
import com.facebook.react.ReactPackage;
import com.facebook.react.defaults.DefaultReactHost;
import java.util.Collections;
import java.util.List;

public class MainApplication extends Application implements ReactApplication {

    private ReactHost reactHost;

    @Override
    public ReactHost getReactHost() {
        if (reactHost == null) {
            List<ReactPackage> packages = new PackageList(this).getPackages();
            packages.add(new AlarmPackage());
            boolean isDebug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            reactHost =
                    DefaultReactHost.getDefaultReactHost(
                            getApplicationContext(),
                            packages,
                            "index",
                            "index.android.bundle",
                            null,
                            null,
                            isDebug,
                            Collections.emptyList(),
                            e -> {
                                throw new RuntimeException(e);
                            },
                            null);
        }
        return reactHost;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ReactNativeApplicationEntryPoint.loadReactNative(this);
    }
}
