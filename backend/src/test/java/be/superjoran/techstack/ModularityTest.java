package be.superjoran.techstack;

import java.nio.file.Path;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModule;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.docs.Documenter;

import static org.assertj.core.api.Assertions.assertThat;

class ModularityTest {

    private final ApplicationModules modules = ApplicationModules.of(TechStackApplication.class);

    @Test
    void verifiesModularStructure() {
        modules.verify();
    }

    @Test
    void detectsExpectedModules() {
        assertThat(modules.stream().map(module -> module.getIdentifier().toString()))
                .containsExactlyInAnyOrder("api", "system");
    }

    @Test
    void pointsModuleDependenciesOneWay() {
        assertThat(dependenciesOf("system")).containsExactlyInAnyOrder("api");
    }

    @Test
    void writesDocumentation() {
        new Documenter(modules).writeModulesAsPlantUml().writeIndividualModulesAsPlantUml().writeModuleCanvases();

        assertThat(Path.of("target", "spring-modulith-docs"))
                .isDirectoryContaining("glob:**/components.puml")
                .isDirectoryContaining("glob:**/module-system.puml")
                .isDirectoryContaining("glob:**/module-system.adoc");
    }

    private Stream<String> dependenciesOf(String module) {
        ApplicationModule applicationModule = modules.getModuleByName(module).orElseThrow();
        return applicationModule
                .getDirectDependencies(modules)
                .uniqueModules()
                .map(dependency -> dependency.getIdentifier().toString());
    }
}
