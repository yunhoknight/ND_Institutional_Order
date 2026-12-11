FROM node:22.12.0-bookworm-slim AS frontend
WORKDIR /build
COPY package.json package-lock.json tsconfig.json index.html ./
COPY ui ./ui
RUN npm ci && npm run build

FROM maven:3.9.9-eclipse-temurin-17 AS backend
WORKDIR /build
COPY pom.xml ./
RUN mvn -B dependency:go-offline
COPY src ./src
COPY --from=frontend /build/src/main/resources/static ./src/main/resources/static
RUN mvn -B -DskipTests package

FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
RUN groupadd --system app && useradd --system --gid app --home-dir /app app
COPY --from=backend --chown=app:app /build/target/intake-1.0.0.jar /app/app.jar
USER app
EXPOSE 8187
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
