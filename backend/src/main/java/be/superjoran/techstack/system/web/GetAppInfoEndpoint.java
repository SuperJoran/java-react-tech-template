package be.superjoran.techstack.system.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import be.superjoran.techstack.api.GetAppInfoApi;
import be.superjoran.techstack.api.model.GetAppInfoResponse;

@RestController
class GetAppInfoEndpoint implements GetAppInfoApi {

    private final String name;

    GetAppInfoEndpoint(@Value("${spring.application.name}") String name) {
        this.name = name;
    }

    @Override
    public ResponseEntity<GetAppInfoResponse> getAppInfo() {
        return ResponseEntity.ok(new GetAppInfoResponse(name));
    }
}
