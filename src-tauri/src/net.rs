//! One HTTPS client (Windows SChannel and certificate store) for lyrics and weather.

use std::{sync::LazyLock, time::Duration};
use ureq::{
    tls::{RootCerts, TlsConfig, TlsProvider},
    Agent,
};

static AGENT: LazyLock<Agent> = LazyLock::new(|| {
    Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(12)))
        .user_agent(concat!("DynamicIsland/", env!("CARGO_PKG_VERSION")))
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .into()
});

pub fn agent() -> &'static Agent {
    &AGENT
}
