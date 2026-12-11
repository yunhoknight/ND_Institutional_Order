package demo.service;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Matcher;
import java.util.zip.GZIPInputStream;

final class ShippingAreas {
  private final Map<String,String> types = new HashMap<>();

  ShippingAreas() {
    var resource = Objects.requireNonNull(getClass().getResourceAsStream("/shipping-areas.tsv.gz"));
    try (var lines = new BufferedReader(new InputStreamReader(new GZIPInputStream(resource), StandardCharsets.UTF_8))) {
      String line;
      while ((line = lines.readLine()) != null) {
        int split = line.lastIndexOf('\t');
        types.put(line.substring(0,split),line.substring(split+1));
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  String lookup(String zip, Matcher street) {
    String type = types.getOrDefault(zip,"UNKNOWN");
    if (!type.equals("MIXED")) return type;
    if (street == null) return "UNKNOWN";
    String key = String.join("\t",zip,street.group(1),street.group(2)==null ? "0" : "1",
        Integer.toString(Integer.parseInt(street.group(3))),
        street.group(4)==null ? "0" : Integer.toString(Integer.parseInt(street.group(4))));
    return types.getOrDefault(key,"UNKNOWN");
  }
}
