package cn.edu.hebut.yixing.system.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface SystemProbeMapper {
    @Select("SELECT 1")
    Integer readProbe();
}
