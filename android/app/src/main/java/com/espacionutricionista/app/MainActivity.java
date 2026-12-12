package com.espacionutricionista.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeSyncPlugin.class);
        registerPlugin(LocalPhotoCryptoPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
