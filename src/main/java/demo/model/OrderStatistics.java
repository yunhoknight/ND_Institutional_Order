package demo.model;

public record OrderStatistics(
    long count, long saleTotal, long waiting, long confirmed, long estimatedSavings) {}
