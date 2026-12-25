//! Current weather from Open-Meteo (free, no key).

use serde::Serialize;
use serde_json::Value;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Weather {
    pub place: String,
    pub temperature: f64,
    pub feels_like: f64,
    pub code: i64,
    pub is_day: bool,
    pub humidity: f64,
    pub wind: f64,
    pub max: f64,
    pub min: f64,
}

fn json(url: &str, query: &[(&str, &str)]) -> Result<Value, String> {
    let mut request = crate::net::agent().get(url);
    for (k, v) in query {
        request = request.query(k, v);
    }
    let mut response = request.call().map_err(|e| e.to_string())?;
    response.body_mut().read_json().map_err(|e| e.to_string())
}

pub fn fetch(city: &str, language: &str) -> Result<Weather, String> {
    let geo = json(
        "https://geocoding-api.open-meteo.com/v1/search",
        &[("name", city), ("count", "1"), ("language", language)],
    )?;
    let place = geo["results"].get(0).ok_or("city-not-found")?;
    let lat = place["latitude"].as_f64().ok_or("city-not-found")?.to_string();
    let lon = place["longitude"].as_f64().ok_or("city-not-found")?.to_string();

    let data = json(
        "https://api.open-meteo.com/v1/forecast",
        &[
            ("latitude", &lat),
            ("longitude", &lon),
            ("current", "temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m"),
            ("daily", "temperature_2m_max,temperature_2m_min"),
            ("wind_speed_unit", "ms"),
            ("timezone", "auto"),
            ("forecast_days", "1"),
        ],
    )?;
    let now = &data["current"];
    let number = |v: &Value| v.as_f64().unwrap_or(0.0);
    Ok(Weather {
        place: place["name"].as_str().unwrap_or(city).to_string(),
        temperature: now["temperature_2m"].as_f64().ok_or("no-data")?,
        feels_like: number(&now["apparent_temperature"]),
        code: now["weather_code"].as_i64().unwrap_or(0),
        is_day: now["is_day"].as_i64() != Some(0),
        humidity: number(&now["relative_humidity_2m"]),
        wind: number(&now["wind_speed_10m"]),
        max: number(&data["daily"]["temperature_2m_max"][0]),
        min: number(&data["daily"]["temperature_2m_min"][0]),
    })
}
