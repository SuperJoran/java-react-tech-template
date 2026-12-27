package be.superjoran.techstack;

import java.io.IOException;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;

import be.superjoran.techstack.SpaFallbackConfiguration.SpaFallbackResourceResolver;

import static org.assertj.core.api.Assertions.assertThat;

class SpaFallbackConfigurationTest {

    private static final Resource LOCATION = new ClassPathResource("static/");

    private static final Resource INDEX = new ClassPathResource("static/index.html");

    private final SpaFallbackResourceResolver resolver = new SpaFallbackResourceResolver();

    @Test
    void servesExistingFile() throws IOException {
        assertThat(resolver.getResource("index.html", LOCATION)).isEqualTo(INDEX);
    }

    @ParameterizedTest
    @ValueSource(strings = {"orders", "orders/history"})
    void fallsBackToIndexForClientRoute(String path) throws IOException {
        assertThat(resolver.getResource(path, LOCATION)).isEqualTo(INDEX);
    }

    @ParameterizedTest
    @ValueSource(strings = {"assets/missing.js", "api", "api/unknown", "actuator", "actuator/unknown"})
    void findsNothingForMissingFileOrBackendRoute(String path) throws IOException {
        assertThat(resolver.getResource(path, LOCATION)).isNull();
    }
}
