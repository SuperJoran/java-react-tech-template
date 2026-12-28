package be.superjoran.techstack;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.springframework.context.event.EventListener;
import org.springframework.data.repository.Repository;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.event.TransactionalEventListener;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.PackageMatcher;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleNameEndingWith;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noMethods;

class ArchitectureTest {

    private static final String ROOT = TechStackApplication.class.getPackageName();

    private static final JavaClasses CLASSES =
            new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests()).importPackages(ROOT);

    @Test
    void mapsEntitiesToTheSchemaOfTheirModule() {
        classes()
                .that()
                .areAnnotatedWith(Entity.class)
                .should(beMappedToTheSchemaOfTheirModule())
                .because(
                        "a module owns its tables and never reads those of another module; "
                                + "set @Table(schema = \"<module>\") and get other modules' data through their "
                                + "queries package, or keep a copy fed by their events")
                .allowEmptyShould(true)
                .check(CLASSES);
    }

    @Test
    void keepsPersistenceOutOfTheWebLayer() {
        noClasses()
                .that()
                .resideInAPackage(ROOT + ".*.web..")
                .should()
                .dependOnClassesThat()
                .areAnnotatedWith(Entity.class)
                .orShould()
                .dependOnClassesThat()
                .areAssignableTo(Repository.class)
                .because(
                        "OSIV is off; call a command handler or query of the module, which returns records "
                                + "built inside its transaction")
                .check(CLASSES);
    }

    @Test
    void implementsTheGeneratedApiInEveryEndpoint() {
        classes()
                .that()
                .resideInAPackage(ROOT + ".*..")
                .and()
                .areMetaAnnotatedWith(Controller.class)
                .should()
                .resideInAPackage(ROOT + ".*.web..")
                .andShould()
                .haveSimpleNameEndingWith("Endpoint")
                .andShould()
                .implement(resideInAPackage(ROOT + ".api").and(simpleNameEndingWith("Api")))
                .because(
                        "the contract comes first; add the operation to api/openapi.yaml and implement the "
                                + "generated XxxApi as XxxEndpoint in the web package of the module")
                .check(CLASSES);
    }

    @Test
    void declaresEventsAsRecords() {
        classes()
                .that()
                .resideInAPackage(ROOT + ".*.events..")
                .and()
                .doNotHaveSimpleName("package-info")
                .should()
                .beRecords()
                .because("a domain event is immutable")
                .allowEmptyShould(true)
                .check(CLASSES);
    }

    @Test
    void exposesOnlyInterfacesAndValuesAsQueries() {
        classes()
                .that()
                .resideInAPackage(ROOT + ".*.queries..")
                .should()
                .beInterfaces()
                .orShould()
                .beRecords()
                .orShould()
                .beEnums()
                .because("other modules see only the queries and their results; implement the interface in internal")
                .allowEmptyShould(true)
                .check(CLASSES);
    }

    @Test
    void keepsInternalsOutOfQueries() {
        noClasses()
                .that()
                .resideInAPackage(ROOT + ".*.queries..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage(ROOT + ".*.internal..")
                .because("a query returns records of its own package, never entities or other internals")
                .allowEmptyShould(true)
                .check(CLASSES);
    }

    @Test
    void consumesEventsThroughTheOutbox() {
        noMethods()
                .should()
                .beAnnotatedWith(EventListener.class)
                .orShould()
                .beAnnotatedWith(TransactionalEventListener.class)
                .because(
                        "listeners run after commit, asynchronously and in their own transaction; "
                                + "use @ApplicationModuleListener")
                .check(CLASSES);
    }

    private static ArchCondition<JavaClass> beMappedToTheSchemaOfTheirModule() {
        return new ArchCondition<>("be mapped to the schema of their module") {
            @Override
            public void check(JavaClass entity, ConditionEvents events) {
                Optional<String> module =
                        PackageMatcher.of(ROOT + ".(*)..")
                                .match(entity.getPackageName())
                                .map(match -> match.getGroup(1));
                String schema = entity.tryGetAnnotationOfType(Table.class).map(Table::schema).orElse("");
                events.add(
                        new SimpleConditionEvent(
                                entity,
                                module.filter(schema::equals).isPresent(),
                                "%s in module '%s' is mapped to schema '%s'"
                                        .formatted(entity.getName(), module.orElse(""), schema)));
            }
        };
    }
}
