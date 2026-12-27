/* Independent read-only cross-check, to compile against MIT-licensed nanoem. */
#include "ext/document.h"
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
static nanoem_model_t *reference(void *cookie,const nanoem_unicode_string_t *ignored,nanoem_unicode_string_factory_t *fac,nanoem_status_t *status){
  FILE *f=fopen("examples/orbite/Kilo.pmd","rb"); if(!f)return NULL;
  fseek(f,0,SEEK_END);size_t n=ftell(f);rewind(f);
  unsigned char *data=malloc(n);
  if(!data||fread(data,1,n,f)!=n)return NULL;
  fclose(f);
  nanoem_model_t *m=nanoemModelCreate(fac,status);
  nanoem_buffer_t *b=nanoemBufferCreate(data,n,status);
  nanoemModelLoadFromBuffer(m,b,status);
  nanoem_rsize_t count;
  nanoemModelGetAllMorphObjects(m,&count);
  printf("morphs=%zu ",count);
  nanoemBufferDestroy(b);free(data);
  return m;
}
int main(int argc, char **argv){
  int result=0;
  for(int i=1;i<argc;i++){
    FILE *f=fopen(argv[i],"rb"); if(!f)return 2;
    fseek(f,0,SEEK_END);size_t n=ftell(f);rewind(f);
    unsigned char *data=malloc(n);
    if(!data||fread(data,1,n,f)!=n)return 3;
    fclose(f);
    nanoem_status_t status=NANOEM_STATUS_SUCCESS;
    nanoem_unicode_string_factory_t *fac=nanoemUnicodeStringFactoryCreate(&status);
    nanoem_buffer_t *buffer=nanoemBufferCreate(data,n,&status);
    nanoem_rsize_t count=0;
    int success=0;
    printf("%s ",argv[i]);
    if(strstr(argv[i],".pmm")){
      nanoem_document_t *doc=nanoemDocumentCreate(fac,&status);
      nanoemDocumentSetParseModelCallback(doc,reference);
      success=nanoemDocumentLoadFromBuffer(doc,buffer,&status);
      nanoem_document_model_t *const *models=nanoemDocumentGetAllModelObjects(doc,&count);
      printf("models=%zu ",count);
      if(success)for(int j=0;j<count;j++){
        nanoem_rsize_t nb,nm;
        nanoemDocumentModelGetAllBoneKeyframeObjects(models[j],&nb);
        nanoemDocumentModelGetAllMorphKeyframeObjects(models[j],&nm);
        printf("slot%d=%zu+%zu ",j,nb,nm);
      }
      nanoemDocumentGetAllAccessoryObjects(doc,&count);
      printf("props=%zu ",count);
      nanoemDocumentDestroy(doc);
    }else if(strstr(argv[i],".vmd")){
      nanoem_motion_t *motion=nanoemMotionCreate(fac,&status);
      success=nanoemMotionLoadFromBufferVMD(motion,buffer,0,&status);
      nanoemMotionGetAllBoneKeyframeObjects(motion,&count);
      printf("keys=%zu ",count);
      nanoemMotionDestroy(motion);
    }else{
      nanoem_model_t *model=nanoemModelCreate(fac,&status);
      success=nanoemModelLoadFromBuffer(model,buffer,&status);
      nanoemModelGetAllVertexObjects(model,&count);
      printf("vertices=%zu ",count);
      nanoemModelDestroy(model);
    }
    printf("status=%d offset=%zu/%zu\n",(int)status,nanoemBufferGetOffset(buffer),n);
    if(!success || status!=NANOEM_STATUS_SUCCESS || nanoemBufferGetOffset(buffer)!=n)result=1;
    nanoemBufferDestroy(buffer);
    nanoemUnicodeStringFactoryDestroy(fac);
    free(data);
  }
  return result;
}
