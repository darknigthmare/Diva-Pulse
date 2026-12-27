/* PER-01. Rasterize the static symbols once at the actual canvas density.
 * The countdown arcs, paths and transient fades remain time driven. */
(function(root){
    'use strict';
    function atlas(app,radius,ratio,contrast,colors){
        const previous=app.noteAtlas;
        if(previous && previous.radius===radius && previous.ratio===ratio &&
            previous.contrast===contrast)return previous;
        const half=Math.ceil((radius+12)*ratio),tile=half*2;
        if(!(half>0&&half<=136))return null;
        const image=previous?.image||document.createElement('canvas');
        image.width=6*tile;
        image.height=3*tile;
        const ctx=image.getContext('2d',{willReadFrequently:true});
        if(!ctx)return null;
        ctx.setTransform(ratio,0,0,ratio,0,0);
        const size=tile/ratio;
        for(let lane=0;lane<6;lane++){
            const x=size*(lane+.5);
            // Row 0 has the target including its dark outline. Rows 1 and
            // 2 are the fully visible and initial moving symbols.
            app.drawGlyph(ctx,lane,x,size*.5,radius,colors[lane],contrast?1:.5,contrast);
            if(contrast){
                ctx.beginPath();
                ctx.arc(x,size*.5,radius+7,0,Math.PI*2);
                ctx.strokeStyle='#071323';
                ctx.lineWidth=5;
                ctx.stroke();
            }
            app.drawGlyph(ctx,lane,x,size*1.5,radius,colors[lane],1,contrast);
            app.drawGlyph(ctx,lane,x,size*2.5,radius,colors[lane],.15,contrast);
        }
        app.noteAtlas={image,radius,ratio,contrast,draw(target,lane,x,y,row){
            // Align one source pixel with one backing pixel, even at 1.5x.
            const left=(Math.round(x*ratio)-half)/ratio;
            const top=(Math.round(y*ratio)-half)/ratio;
            target.drawImage(image,lane*tile,row*tile,tile,tile,left,top,size,size);
        }};
        return app.noteAtlas;
    }
    root.PulseNoteTiles={atlas};
})(globalThis);
