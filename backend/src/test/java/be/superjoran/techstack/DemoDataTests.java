package be.superjoran.techstack;

import java.util.Arrays;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;

class DemoDataTests {

    private static boolean hasDemoData(Flyway flyway) {
        return Arrays.stream(flyway.info().applied()).anyMatch(info -> info.getScript().endsWith("R__demo_data.sql"));
    }

    @Nested
    @SpringBootTest
    @ActiveProfiles("local")
    @Import(WithLocalProfile.DedicatedPostgres.class)
    class WithLocalProfile {

        @Autowired Flyway flyway;

        @Test
        void loadsDemoData() {
            assertThat(hasDemoData(flyway)).isTrue();
        }

        @TestConfiguration(proxyBeanMethods = false)
        static class DedicatedPostgres {

            @Bean
            @ServiceConnection
            PostgreSQLContainer demoDataPostgresContainer() {
                return new PostgreSQLContainer(TestcontainersConfiguration.POSTGRES_IMAGE);
            }
        }
    }

    @Nested
    @SpringBootTest
    @Import(TestcontainersConfiguration.class)
    class WithoutProfile {

        @Autowired Flyway flyway;

        @Test
        void loadsNoDemoData() {
            assertThat(hasDemoData(flyway)).isFalse();
        }
    }
}
