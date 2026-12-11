package demo.model;

public record SessionIdentity(String scope, String user, Integer revision) {}
