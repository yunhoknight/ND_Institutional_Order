package demo.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ShippingPolicyTest {
  @Test void quantityThresholdAndRegionalChargesAreIndependent() {
    var p = new ObjectMapper().createObjectNode()
        .put("판매단가","10000").put("무료배송기준금액","50000")
        .put("기본배송비","3000").put("배송비부과기준","SINGLE").put("배송비부과기준수량","2")
        .put("제주배송여부","Y").put("제주지역배송비","4000")
        .put("도서산간배송여부","N").put("도서산간지역배송비","6000");
    assertEquals(new ShippingPolicy.Estimate(6000L,4000L,"JEJU",false), ShippingPolicy.estimate(p,3,"JEJU"));
    assertEquals(new ShippingPolicy.Estimate(0L,4000L,"JEJU",false), ShippingPolicy.estimate(p,5,"JEJU"));
    assertEquals(new ShippingPolicy.Estimate(3000L,null,"REMOTE",true), ShippingPolicy.estimate(p,2,"REMOTE"));
    p.put("배송비부과기준","BUNDLE");
    assertEquals(new ShippingPolicy.Estimate(3000L,0L,"REGULAR",false), ShippingPolicy.estimate(p,3,"REGULAR"));
    p.put("무료배송여부","Y").put("도서산간배송여부","Y");
    assertEquals(new ShippingPolicy.Estimate(0L,6000L,"REMOTE",false), ShippingPolicy.estimate(p,1,"REMOTE"));
    p.removeAll();
    assertEquals(new ShippingPolicy.Estimate(null,null,"UNKNOWN",false), ShippingPolicy.estimate(p,1,"UNKNOWN"));
  }
}
